"""Install the pinned standalone GUI from ScratchStudio or the npm registry."""
import hashlib
import shutil
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "lessons/scratch/gui"
SHA = "08e1f9d26b688f20bdcfd0f76e11cea934d547b03bbd01b62c66db18d30d9786"
URL = "https://registry.npmjs.org/@scratch/scratch-gui/-/scratch-gui-16.1.0.tgz"


def install():
    marker = OUT / ".installed"
    if marker.exists() and marker.read_text() == SHA and (OUT / "scratch-gui-standalone.js").exists():
        return
    with tempfile.TemporaryDirectory() as tmp:
        archive = ROOT.parent / "ScratchStudio/scratch-scratch-gui-16.1.0.tgz"
        if not archive.exists():
            archive = Path(tmp) / "gui.tgz"
            urllib.request.urlretrieve(URL, archive)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA:
            raise ValueError("Scratch GUI checksum mismatch")
        with tarfile.open(archive, "r|gz") as source:
            for entry in source:
                name = entry.name.removeprefix("package/dist/")
                if entry.name == "package/LICENSE":
                    name = "LICENSE.txt"
                elif name == entry.name or name.startswith(("types/", "scratch-gui.js")):
                    continue
                target = (OUT / name).resolve()
                if entry.isfile() and target.is_relative_to(OUT):
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with target.open("wb") as stream:
                        shutil.copyfileobj(source.extractfile(entry), stream)
        marker.write_text(SHA)


if __name__ == "__main__":
    install()
