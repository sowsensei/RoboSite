import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASH = shutil.which('bash') or (r'C:\Program Files\Git\bin\bash.exe' if Path(r'C:\Program Files\Git\bin\bash.exe').exists() else None)


@unittest.skipUnless(BASH, 'bash is required for the deployment builder')
class BuildPartialsTest(unittest.TestCase):
    def test_real_pages_keep_contents_around_both_placeholders(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            shutil.copytree(ROOT / 'partials', root / 'partials')
            pages = {
                'login.html': ('id="login-form"', '/js/portal.js', '<meta charset="utf-8">'),
                'admin.html': ('id="admin-login-form"', 'id="student-dialog"', '/js/portal.js'),
                'profile.html': ('id="profile-name"', '/js/portal.js'),
                'lessons/solidcraft/box.html': ('Небольшая коробочка', 'assets/box.sc', '/js/solidcraft-screenshot-zoom.js'),
            }
            for name in pages:
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / name, target)
            subprocess.run([BASH, str(ROOT / 'deploy/build-partials.sh'), str(root)], check=True, capture_output=True)
            for name, markers in pages.items():
                html = (root / name).read_text(encoding='utf-8')
                for marker in markers:
                    with self.subTest(page=name, marker=marker):
                        self.assertIn(marker, html)
                self.assertIn('</html>', html)


if __name__ == '__main__':
    unittest.main()
