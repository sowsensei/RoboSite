import http.cookiejar
import base64
import io
import zipfile
from xml.etree import ElementTree
from contextlib import closing
import json
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PortalTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = dict(os.environ, ROBOSITE_DATA=self.tmp.name, PYTHONIOENCODING='utf-8')
        result = subprocess.run([sys.executable, str(ROOT / 'server/portal.py'), '--init-admin'], env=self.env, capture_output=True, text=True, check=True)
        self.admin_code = result.stdout.strip().split()[-1]
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0)); self.port = sock.getsockname()[1]
        self.base = f'http://127.0.0.1:{self.port}'
        self.process = subprocess.Popen([sys.executable, str(ROOT / 'server/portal.py'), '--port', str(self.port)], env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        for _ in range(100):
            try: self.get('/api/session'); break
            except urllib.error.URLError: time.sleep(.02)
        else: self.fail('server did not start')

    def tearDown(self):
        self.process.terminate(); self.process.wait(timeout=5); self.tmp.cleanup()

    def get(self, path):
        with self.client.open(self.base + path) as response: return json.load(response)

    def post(self, path, body, csrf=''):
        req = urllib.request.Request(self.base + path, data=json.dumps(body).encode(), headers={'Content-Type':'application/json', 'Origin':self.base, 'X-CSRF-Token':csrf}, method='POST')
        with self.client.open(req) as response: return json.load(response)

    def login(self, code, admin=False):
        self.post('/api/login', {'code':code, 'admin':admin})
        return self.get('/api/session')

    def test_scratch_sandbox_scripts_without_session(self):
        assets = ROOT / 'lessons/scratch/gui/static/assets'
        names = ('runner', 'measure-svg', 'paper-core.min', 'paper-import')
        if not assets.is_dir():
            self.skipTest('Scratch GUI is not installed')
        for name in names:
            matches = list(assets.glob(name + '.*.js'))
            self.assertEqual(len(matches), 1, name)
            request = urllib.request.Request(
                self.base + '/static/assets/' + matches[0].name + '?resource',
                headers={'Origin': 'null'},
            )
            with self.client.open(request) as response:
                self.assertEqual(response.status, 200)
                self.assertIn('javascript', response.headers['Content-Type'])
                self.assertEqual(response.read(), matches[0].read_bytes())
        for path in ('/static/assets/other.0123456789abcdef0123.js',
                     '/lessons/scratch/gui/scratch-gui-standalone.js'):
            with self.assertRaises(urllib.error.HTTPError) as denied:
                self.client.open(self.base + path)
            self.assertEqual(denied.exception.code, 403)

    def test_labyrinth_lesson(self):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {
            'first': 'Иван', 'last': 'Тест', 'birth': '2016-01-01',
        }, admin['csrf'])
        folder = self.base + '/content/scratch/lessons/04-labyrinth/'
        with self.client.open(folder + 'Materials.zip') as response:
            with zipfile.ZipFile(io.BytesIO(response.read())) as archive:
                self.assertEqual(len([n for n in archive.namelist() if n.endswith('.sb3')]), 6)
        self.post('/api/logout', {}, admin['csrf'])
        pupil = self.login(student['code'])
        with self.client.open(folder + 'assets.zip') as response:
            with zipfile.ZipFile(io.BytesIO(response.read())) as assets:
                starter = assets.read('Карты.sb3')
        path = '/api/scratch'
        create = {'action': 'create', 'lesson': 'labyrinth'}
        pid = self.post(path, create, pupil['csrf'])['id']
        self.assertEqual(self.post(path, create, pupil['csrf'])['id'], pid)
        self.post(path, dict(action='save', id=pid, revision=0,
                             file=base64.b64encode(starter).decode()), pupil['csrf'])
        self.post(path, dict(action='submit', id=pid, revision=1), pupil['csrf'])
        self.post('/api/logout', {}, pupil['csrf'])
        admin = self.login(self.admin_code, True)
        self.post(path, dict(action='accepted', id=pid, revision=2), admin['csrf'])
        with closing(sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')) as db:
            reward = db.execute("SELECT SUM(amount) FROM token_ledger WHERE source='adjust:scratch:labyrinth'").fetchone()
            self.assertEqual(reward[0], 1)

    def test_scratch_basketball_lesson(self):
        self.check_scratch_lesson('basketball', '05-basketball', 5, 'Площадка.sb3', '5. Баскетбол.sb3')

    def test_scratch_lava_lesson(self):
        self.check_scratch_lesson('lava', '06-lava', 7, 'Старт.sb3', '07. Игра.sb3')

    def check_scratch_lesson(self, lesson, folder_name, count, starter, final):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {
            'first': 'Иван', 'last': 'Тест', 'birth': '2016-01-01',
        }, admin['csrf'])
        folder = self.base + f'/content/scratch/lessons/{folder_name}/'
        with self.client.open(folder + 'Materials.zip') as response:
            with zipfile.ZipFile(io.BytesIO(response.read())) as archive:
                self.assertEqual(len([n for n in archive.namelist() if n.endswith('.sb3')]), count)
                game = archive.read(final)
        self.post('/api/logout', {}, admin['csrf'])
        pupil = self.login(student['code'])
        if lesson == 'lava':
            with self.client.open(folder + urllib.parse.quote(starter)) as response:
                start_file = response.read()
            with zipfile.ZipFile(io.BytesIO(game)) as finished:
                result = json.loads(finished.read('project.json'))['targets']
                self.assertEqual({t['name'] for t in result if not t['isStage']},
                                 {'Искра', 'Островки', 'Скалы', 'Магма', 'Цифры', 'Панель', 'Заставка'})
                definitions = [b for t in result for b in t['blocks'].values()
                               if isinstance(b, dict) and b['opcode'] == 'procedures_definition']
                self.assertEqual(len(definitions), 8)
                self.assertTrue(all(b['next'] for b in definitions))
        else:
            with self.client.open(folder + 'assets.zip') as response:
                with zipfile.ZipFile(io.BytesIO(response.read())) as assets:
                    start_file = assets.read(starter)
        with zipfile.ZipFile(io.BytesIO(start_file)) as project:
            targets = json.loads(project.read('project.json'))['targets']
            self.assertFalse(any(t['blocks'] for t in targets))
            if lesson == 'lava':
                self.assertFalse(any(t['variables'] for t in targets))
                for key in ('costumes', 'sounds'):
                    self.assertEqual([t[key] for t in targets], [t[key] for t in result])
        path = '/api/scratch'
        pid = self.post(path, {'action': 'create', 'lesson': lesson}, pupil['csrf'])['id']
        self.post(path, dict(action='save', id=pid, revision=0,
                             file=base64.b64encode(game).decode()), pupil['csrf'])
        self.post(path, dict(action='submit', id=pid, revision=1), pupil['csrf'])
        self.post('/api/logout', {}, pupil['csrf'])
        admin = self.login(self.admin_code, True)
        self.post(path, dict(action='accepted', id=pid, revision=2), admin['csrf'])
        with closing(sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')) as db:
            reward = db.execute("SELECT SUM(amount) FROM token_ledger WHERE source=?",
                                ('adjust:scratch:' + lesson,)).fetchone()
            self.assertEqual(reward[0], 1)

    def test_scratch_private_history_and_review(self):
        path = '/api/scratch'
        def sb3(name):
            stream = io.BytesIO()
            with zipfile.ZipFile(stream, 'w') as archive:
                archive.writestr('project.json', json.dumps({'targets':[{'isStage':True,'name':name}]}))
            return base64.b64encode(stream.getvalue()).decode()

        admin = self.login(self.admin_code, True)
        users = [self.post('/api/admin/create', {
            'first':name, 'last':'Тест', 'birth':'2016-01-01'
        }, admin['csrf']) for name in ('Иван', 'Анна')]
        self.post('/api/logout', {}, admin['csrf'])
        first = self.login(users[0]['code'])
        self.assertFalse(first['scratch_welcome_seen'])
        for _ in range(2):
            self.post(path, {'action':'welcome'}, first['csrf'])
        self.assertTrue(self.get('/api/session')['scratch_welcome_seen'])
        with self.assertRaises(urllib.error.HTTPError):
            self.post(path, {'action':'create','title':'Extra'}, first['csrf'])
        with self.assertRaises(urllib.error.HTTPError):
            self.post(path, {'action': 'create', 'lesson': 'atelier'}, first['csrf'])
        own = {'action':'create', 'lesson':'own'}
        self.assertEqual(self.post(path, own, first['csrf']), self.post(path, own, first['csrf']))
        for lesson in ('02-flappy-bird', '03-arkanoid', '04-labyrinth', '05-basketball', '06-lava'):
            with self.assertRaises(urllib.error.HTTPError) as denied:
                self.client.open(self.base + f'/content/scratch/lessons/{lesson}/Materials.zip')
            self.assertEqual(denied.exception.code, 403)
        create = {'action':'create','lesson':'flappy','owner':users[1]['id']}
        pid = self.post(path, create, first['csrf'])['id']
        for action in ('archive','rename'):
            with self.assertRaises(urllib.error.HTTPError):
                self.post(path, {'action': action, 'id':pid, 'title':'Extra','revision':0}, first['csrf'])
        self.assertEqual(self.post(path, create, first['csrf'])['id'], pid)
        get = path + '?id=' + pid
        self.assertFalse(self.get(get)['tour_seen'])
        for _ in range(2):
            self.post(path, {'action':'editor-tour'}, first['csrf'])
        self.assertTrue(self.get(get)['tour_seen'])
        self.assertTrue(self.get(path+'?id='+self.post(path, own, first['csrf'])['id'])['tour_seen'])
        self.assertEqual(self.get(get)['owner'], first['user']['id'])
        def change(action, revision, **data):
            return self.post(path, dict(id=pid, action=action, revision=revision, **data), first['csrf'])
        with self.assertRaises(urllib.error.HTTPError):
            change('save', 0, file='broken')
        change('save', 0, file=sb3('one'))
        with self.assertRaises(urllib.error.HTTPError) as err:
            change('save', 0, file=sb3('old'))
        self.assertEqual(err.exception.code, 409)
        change('save', 1, file=sb3('two'))
        change('restore', 2, version=1)
        self.assertEqual(self.get(get+'&action=file')['file'], self.get(get+'&action=file&version=1')['file'])
        change('submit', 3)
        for action in ('accepted','save','template'):
            with self.assertRaises(urllib.error.HTTPError):
                change(action, 4, file=sb3('three'))
        self.post('/api/logout', {}, first['csrf'])
        other = self.login(users[1]['code'])
        self.assertFalse(other['scratch_welcome_seen'])
        self.assertEqual(self.get(path+'?owner='+first['user']['id'])['projects'], [])
        self.assertFalse(self.get(path+'?id='+self.post(path, own, other['csrf'])['id'])['tour_seen'])
        with self.assertRaises(urllib.error.HTTPError):
            self.get(get+'&action=file')
        with self.assertRaises(urllib.error.HTTPError):
            self.post(path, dict(id=pid,action='archive',revision=4), other['csrf'])
        self.post('/api/logout', {}, other['csrf'])
        admin = self.login(self.admin_code, True)
        self.post(path, dict(id=pid,action='accepted',revision=4,note='Хорошо'), admin['csrf'])
        self.assertEqual(self.get(get)['state'], 'accepted')
        self.assertEqual(self.get(get)['note'], 'Хорошо')
        self.post(path, dict(id=pid,action='template',revision=5,stage='gravity'), admin['csrf'])
        self.assertEqual(self.get(get)['state'], 'draft')
        self.assertEqual(len(self.get(get)['history']), 4)
        with closing(sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')) as db:
            self.assertEqual(db.execute("SELECT SUM(amount) FROM token_ledger WHERE source='adjust:scratch:flappy'").fetchone()[0], 1)

    def test_python_guide_is_per_student_and_independent_of_grades(self):
        admin = self.login(self.admin_code, True)
        users = [self.post('/api/admin/create', {
            'first':name, 'last':'Тест', 'birth':'2016-01-01'
        }, admin['csrf']) for name in ('Иван', 'Анна')]
        with self.assertRaises(urllib.error.HTTPError):
            self.post('/api/guide/seen', {'step':'run-v1'}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        first = self.login(users[0]['code'])
        guide = self.get('/api/progress')['python_guide']
        self.assertEqual(guide['seen'], [])
        steps = [step['id'] for step in guide['steps']]
        self.assertEqual(len(set(steps)), len(steps))
        with self.assertRaises(urllib.error.HTTPError):
            self.post('/api/guide/seen', {'step':'unknown'}, first['csrf'])
        for step in [steps[0], *steps[:-1]]:
            self.post('/api/guide/seen', {'step':step}, first['csrf'])
        self.post('/api/logout', {}, first['csrf'])
        other = self.login(users[1]['code'])
        self.assertEqual(self.get('/api/progress')['python_guide']['seen'], [])
        self.post('/api/logout', {}, other['csrf'])
        first = self.login(users[0]['code'])
        saved = self.get('/api/progress')
        self.assertEqual(set(steps) - set(saved['python_guide']['seen']), {steps[-1]})
        self.assertEqual(saved['progress'], {})
        self.post('/api/guide/seen', {'step':steps[-1]}, first['csrf'])
        self.assertEqual(self.get('/api/my-results')['python_guide'], {'seen':len(steps), 'total':len(steps)})

    def test_calendar_access_and_local_month(self):
        path = '/api/admin/calendar/2026-01'
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.get(path)
        self.assertEqual(error.exception.code, 403)
        admin = self.login(self.admin_code, True)
        user = self.post('/api/admin/create', {'first':'Тест', 'last':'Первый', 'birth':'2016-01-01'}, admin['csrf'])
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.get('/api/admin/calendar/2026-13')
        self.assertEqual(error.exception.code, 400)
        # 2025-12-31 19:00 UTC is midnight in Yekaterinburg.
        start = 1767207600
        end = start + 31 * 86400
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db:
            db.execute('UPDATE users SET created=? WHERE id=?', (start-1, user['id']))
            db.executemany('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', [
                (user['id'], 'lesson', 'Вчера', start-1),
                (user['id'], 'lesson', 'Открыт раздел: LEGO EV3', start),
                (user['id'], 'login', 'Вход в профиль', start+1),
                (user['id'], 'teacher', 'Дополнительные токены: +1', start+2),
                (user['id'], 'teacher', 'Преподаватель отменил: Scratch · Игра', start+3),
                (user['id'], 'teacher', 'Преподаватель подтвердил: Scratch · Игра', start+4),
                (user['id'], 'python', 'Задание', end-1),
                (user['id'], 'typing', 'Февраль', end),
            ])
        db.close()
        result = self.get(path)
        self.assertEqual([u['id'] for u in result['students']], [user['id']])
        self.assertEqual([(e['day'], e['time'], e['kind'], e['course']) for e in result['events']], [
            (1, '00:00', 'lesson', 'lego'), (1, '00:00', 'teacher', 'scratch'), (31, '23:59', 'python', 'python')])
        self.assertEqual(self.get('/api/admin/calendar/2026-02')['events'][0]['kind'], 'typing')
        self.post('/api/logout', {}, admin['csrf'])
        student = self.login(user['code'])
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.get(path)
        self.assertEqual(error.exception.code, 403)
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.post('/api/activity', {'kind':'python', 'detail':'fake'}, student['csrf'])
        self.assertEqual(error.exception.code, 400)
        self.post('/api/activity', {'kind':'typing', 'detail':'Тренажёр: 52 знаков/мин'}, student['csrf'])
        self.post('/api/logout', {}, student['csrf'])
        self.login(self.admin_code, True)
        current = self.get('/api/admin/calendar/current')
        self.assertTrue(any(e['course'] == 'typing' and e['detail'].startswith('Тренажёр') for e in current['events']))

    def test_last_learning_activity(self):
        admin = self.login(self.admin_code, True)
        user = self.post('/api/admin/create', {'first':'Тест', 'last':'Первый', 'birth':'2016-01-01'}, admin['csrf'])
        def latest():
            return self.get('/api/admin/users')['users'][0]['last_activity']
        self.assertIsNone(latest())
        self.post('/api/logout', {}, admin['csrf'])
        student = self.login(user['code'])
        self.post('/api/activity', {'kind':'lesson', 'course':'solidcraft', 'detail':'Открыт раздел: Ось'}, student['csrf'])
        self.post('/api/logout', {}, student['csrf'])
        student = self.login(user['code'])
        self.post('/api/logout', {}, student['csrf'])
        admin = self.login(self.admin_code, True)
        self.post('/api/admin/tokens', {'id':user['id'], 'amount':1, 'reason':'Scratch'}, admin['csrf'])
        self.assertEqual(latest()['course'], 'solidcraft')
        self.assertEqual(latest()['kind'], 'lesson')
        self.post('/api/admin/progress-mark', {'id':user['id'], 'item':'stage:data', 'checked':True}, admin['csrf'])
        self.assertEqual(latest()['course'], 'python')
        self.assertEqual(latest()['kind'], 'teacher')

    def assert_lesson_login(self, path, expected):
        with self.client.open(self.base + path) as response:
            login = urllib.parse.urlsplit(response.url)
            self.assertEqual(login.path, '/login.html')
            self.assertEqual(urllib.parse.parse_qs(login.query), {'next': [expected]})

    def test_lesson_login_destination(self):
        for path in ['/lessons/python/', '/lessons/scratch/lesson-1.html',
                     '/lessons/python/index.html?mode=a%26b&tab=1']:
            with self.subTest(path=path):
                self.assert_lesson_login(path, path)
        self.assert_lesson_login('/lessons/python', '/lessons/python/')
        self.assert_lesson_login('/lessons/python/../python/index.html', '/lessons/python/index.html')

    def test_isolation_expiry_and_access(self):
        for path in ['/content/scratch/theory/scratch-art.pdf', '/js/python/basics-data.js']:
            with self.assertRaises(urllib.error.HTTPError) as error: self.client.open(self.base + path)
            self.assertEqual(error.exception.code, 403)
        admin = self.login(self.admin_code, True)
        a = self.post('/api/admin/create', {'first':'Тест', 'last':'Первый', 'birth':'2016-01-01'}, admin['csrf'])
        b = self.post('/api/admin/create', {'first':'Тест', 'last':'Второй', 'birth':'2017-01-01'}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        student = self.login(a['code'])
        self.assertEqual(student['expires'] - int(time.time()) in range(7190,7201), True)
        self.post('/api/progress', {'kind':'python', 'payload':{'completed':['one']}}, student['csrf'])
        with self.assertRaises(urllib.error.HTTPError) as error: self.post('/api/progress', {'kind':'python', 'payload':{}}, 'wrong')
        self.assertEqual(error.exception.code, 403)
        req = urllib.request.Request(self.base + '/js/python/trace.py', headers={'Range':'bytes=0-9'})
        with self.client.open(req) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(len(response.read()), 10)
        self.post('/api/logout', {}, student['csrf'])
        other = self.login(b['code'])
        self.assertEqual(self.get('/api/progress')['progress'], {})
        with self.assertRaises(urllib.error.HTTPError) as error: self.client.open(self.base + '/api/admin/users')
        self.assertEqual(error.exception.code, 403)
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db: db.execute('UPDATE sessions SET expires=? WHERE role=?', (int(time.time())-1, 'student'))
        db.close()
        self.assertEqual(self.get('/api/session')['role'], 'guest')
        with self.assertRaises(urllib.error.HTTPError): self.post('/api/progress', {'kind':'python', 'payload':{}}, other['csrf'])

    def test_code_rotation_and_disabling(self):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {'first':'Проверка', 'last':'Кодова', 'birth':'2015-03-02'}, admin['csrf'])
        self.assertEqual(self.post('/api/admin/reveal-code', {'id':student['id']}, admin['csrf'])['code'], student['code'])
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        stored = db.execute('SELECT code_hash,code_cipher FROM users WHERE id=?', (student['id'],)).fetchone()
        self.assertNotIn(student['code'], str(stored))
        with db: db.execute('UPDATE users SET code_cipher=NULL WHERE id=?', (student['id'],))
        db.close()
        with self.assertRaises(urllib.error.HTTPError) as error: self.post('/api/admin/reveal-code', {'id':student['id']}, admin['csrf'])
        self.assertEqual(error.exception.code, 409)
        replacement = self.post('/api/admin/reset-code', {'id':student['id']}, admin['csrf'])['code']
        self.assertEqual(self.post('/api/admin/reveal-code', {'id':student['id']}, admin['csrf'])['code'], replacement)
        self.post('/api/logout', {}, admin['csrf'])
        with self.assertRaises(urllib.error.HTTPError): self.login(student['code'])
        active = self.login(replacement)
        self.assertEqual(active['role'], 'student')
        with self.assertRaises(urllib.error.HTTPError) as error: self.post('/api/admin/reveal-code', {'id':student['id']}, active['csrf'])
        self.assertEqual(error.exception.code, 403)
        self.post('/api/logout', {}, active['csrf'])
        admin = self.login(self.admin_code, True)
        self.post('/api/admin/status', {'id':student['id'], 'active':False}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        with self.assertRaises(urllib.error.HTTPError): self.login(replacement)

    def test_throttling(self):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {'first':'Тест', 'last':'Импорт', 'birth':'2016-05-01'}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        session = self.login(student['code'])
        self.post('/api/logout', {}, session['csrf'])
        for _ in range(12):
            with self.assertRaises(urllib.error.HTTPError): self.login('BAD-CODE')
        with self.assertRaises(urllib.error.HTTPError) as error: self.login(student['code'])
        self.assertEqual(error.exception.code, 429)

    def test_typing_rotation(self):
        admin = self.login(self.admin_code, True)
        for language in ("ru", "en"):
            for difficulty in (1, 2, 3):
                texts = []
                for _ in range(9):
                    result = self.post("/api/typing/start", {
                        "language": language, "difficulty": difficulty,
                    }, admin["csrf"])
                    text = result["text"]
                    self.assertTrue(200 <= len(text) <= 300)
                    self.assertEqual(any(c.isdigit() for c in text), difficulty > 1)
                    self.assertEqual(any(c in "%+!#№$" for c in text), difficulty == 3)
                    texts.append(text)
                self.assertEqual(len(set(texts[:8])), 8)
                self.assertNotIn(texts[8], texts[5:8])

    def test_teacher_typing_best_is_public_and_separate_from_students(self):
        board_path = '/api/leaderboard?language=ru&difficulty=1'
        self.assertIsNone(self.get(board_path)['teacher_cpm'])
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {
            'first': 'Тест', 'last': 'Лидер', 'birth': '2016-05-01',
        }, admin['csrf'])

        def start(session, language='ru', difficulty=1):
            return self.post('/api/typing/start', {
                'language': language, 'difficulty': difficulty,
            }, session['csrf'])

        def finish(session, challenge, elapsed):
            db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
            with db:
                db.execute('UPDATE typing_challenges SET started=? WHERE id=?',
                           (time.time() - elapsed, challenge['id']))
            db.close()
            return self.post('/api/typing/finish', challenge, session['csrf'])['cpm']

        first_attempt = start(admin)
        first = finish(admin, first_attempt, 60)
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.post('/api/typing/finish', first_attempt, admin['csrf'])
        self.assertEqual(error.exception.code, 409)
        slower = finish(admin, start(admin), 120)
        self.assertLess(slower, first)
        self.assertEqual(self.get(board_path)['teacher_cpm'], first)
        best = finish(admin, start(admin), 30)
        self.assertGreater(best, first)
        english = finish(admin, start(admin, 'en', 3), 60)
        self.assertEqual(self.get('/api/leaderboard?language=en&difficulty=3')['teacher_cpm'], english)
        self.assertIsNone(self.get('/api/leaderboard?language=ru&difficulty=3')['teacher_cpm'])
        unfinished = start(admin)

        self.post('/api/logout', {}, admin['csrf'])
        session = self.login(student['code'])
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.post('/api/typing/finish', unfinished, session['csrf'])
        self.assertEqual(error.exception.code, 409)
        student_cpm = finish(session, start(session), 60)

        self.post('/api/logout', {}, session['csrf'])
        board = self.get(board_path)
        self.assertEqual(board['teacher_cpm'], best)
        self.assertEqual([row['cpm'] for row in board['typing']], [student_cpm])

    def test_collection(self):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {'first':'Тест', 'last':'Кот', 'birth':'2016-05-01'}, admin['csrf'])
        self.post('/api/admin/tokens', {'id':student['id'], 'amount':5, 'reason':'Проект'}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        csrf = self.login(student['code'])['csrf']
        self.post('/api/profile', {'avatar':'alex', 'effect':'neon'}, csrf)
        for change in ({'avatar':'king'}, {'effect':'rage'}, {'effect':'bad'}, {'avatar':'uploaded'}):
            with self.assertRaises(urllib.error.HTTPError) as error:
                self.post('/api/profile', change, csrf)
            self.assertEqual(error.exception.code, 400)
        self.post('/api/profile', {'about':'Minecraft'}, csrf)
        user = self.get('/api/session')['user']
        self.assertEqual((user['avatar'], user['effect'], user['about']), ('alex', 'neon', 'Minecraft'))
        results = self.get('/api/my-results')
        self.assertEqual(results['tokens']['earned'], 5)
        for key in ('neon', 'sparks'):
            self.assertEqual(results['effects'][key][1], 2)
        for key in ('chroma', 'legend'):
            self.assertEqual(results['effects'][key][1], 15)
        for group, threshold, effects in [('Minecraft', 5, ('emerald', 'portal')), ('Tekken 8', 10, ('storm', 'rage'))]:
            self.assertEqual(len(results['collections'][group]), 6)
            self.assertEqual(set(results['collections'][group].values()), {threshold})
            for key in effects:
                self.assertEqual(results['effects'][key][1], threshold)
        for avatar in results['collections']['Minecraft']:
            self.post('/api/profile', {'avatar':avatar}, csrf)
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['effect'], 'neon')

    def test_tokens_challenge_and_leaderboards(self):
        with self.assertRaises(urllib.error.HTTPError) as error: self.post('/api/typing/start', {'language':'ru', 'difficulty':1})
        self.assertEqual(error.exception.code, 401)
        with self.assertRaises(urllib.error.HTTPError) as error: self.post('/api/progress', {'kind':'typing', 'payload':{}})
        self.assertEqual(error.exception.code, 401)
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {'first':'Тест', 'last':'Лидер', 'birth':'2016-05-01'}, admin['csrf'])
        self.post('/api/admin/tokens', {'id':student['id'], 'amount':4, 'reason':'Scratch'}, admin['csrf'])
        with self.assertRaises(urllib.error.HTTPError): self.post('/api/admin/tokens', {'id':student['id'], 'amount':-1, 'reason':'Приз'}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        session = self.login(student['code'])
        my_results = self.get('/api/my-results')
        self.assertEqual(my_results['extra_tokens'][0]['reason'], 'Scratch')
        self.assertTrue(my_results['teacher_progress']['sections'])
        self.post('/api/profile', {'avatar':'fox', 'about':''}, session['csrf'])
        self.post('/api/progress', {'kind':'python', 'payload':{'completed':['strings:sign','strings:divider','strings:length','strings:own-sign']}}, session['csrf'])
        for language in ('ru', 'en'):
            for difficulty in (1, 2, 3):
                challenge = self.post('/api/typing/start', {'language':language, 'difficulty':difficulty}, session['csrf'])
                self.assertTrue(200 <= len(challenge['text']) <= 300)
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db: db.execute('UPDATE typing_challenges SET started=?', (time.time()-60,))
        db.close()
        result = self.post('/api/typing/finish', {'id':challenge['id'], 'text':challenge['text'], 'accuracy':92}, session['csrf'])
        self.assertTrue(200 <= result['cpm'] <= 300)
        with self.assertRaises(urllib.error.HTTPError): self.post('/api/typing/finish', {'id':challenge['id'], 'text':challenge['text']}, session['csrf'])
        board = self.get('/api/leaderboard?language=en&difficulty=3')
        self.assertEqual(board['tokens'][0]['earned'], 4)
        self.assertEqual(set(board['tokens'][0]), {'first','last','avatar','effect','earned'})
        self.assertEqual(board['tokens'][0]['avatar'], 'fox')
        self.assertEqual(board['typing'][0]['avatar'], 'fox')
        self.assertEqual(board['tokens'][0]['last'], 'Л.')
        self.assertEqual(board['typing'][0]['last'], 'Л.')
        self.assertEqual(board['typing'][0]['cpm'], result['cpm'])
        self.post('/api/logout', {}, session['csrf'])
        admin = self.login(self.admin_code, True)
        activity = self.get('/api/admin/activity/' + student['id'])
        self.assertEqual(activity['typing_results'][0]['accuracy'], 92)
        lessons = activity['python_lessons']
        self.post('/api/admin/typing-status', {'id':student['id'], 'result_id':activity['typing_results'][0]['id'], 'visible':False}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard?language=en&difficulty=3')['typing'], [])
        self.assertTrue(next(x for x in lessons if x['id']=='strings')['completed'])
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'stage:data', 'checked':True}, admin['csrf'])
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'stage:data', 'checked':True}, admin['csrf'])
        summary = self.get('/api/admin/users')['users'][0]
        self.assertEqual(summary['completed_count'], 1)
        self.assertEqual(summary['total_count'], sum(len(g.get('items', [None])) for section in activity['teacher_progress']['sections'] for g in section['groups']))
        self.assertIn('Работа с данными', summary['last_activity']['detail'])
        events = self.get('/api/admin/activity/' + student['id'])['events']
        self.assertEqual(sum('Преподаватель подтвердил: Python' in e['detail'] for e in events), 1)
        self.assertTrue(any('Собираем текст' in e['detail'] for e in events))
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 5)
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'stage:data', 'checked':False}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 4)
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'stage:data', 'checked':True}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 5)
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'scratch:own', 'checked':True}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 6)
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'scratch:own', 'checked':False}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 5)
        for item in ('lego:base-set:02-gyroboy','lego:any','lego:dual-set:03-elephant'):
            self.post('/api/admin/progress-mark', {'id':student['id'], 'item':item, 'checked':True}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 8)
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'lego:any', 'checked':False}, admin['csrf'])
        self.assertEqual(self.get('/api/leaderboard')['tokens'][0]['earned'], 7)
        with self.assertRaises(urllib.error.HTTPError): self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'scratch:slides', 'checked':True}, admin['csrf'])
        with self.assertRaises(urllib.error.HTTPError): self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'missing', 'checked':True}, admin['csrf'])

    def test_wordcraft_public_course(self):
        subprocess.run([sys.executable, 'scripts/build_wordcraft.py', '--check'], cwd=ROOT, check=True)
        video_lessons = ('note', 'edit', 'font', 'paragraph', 'lists', 'replace', 'table', 'picture', 'layout', 'break', 'pdf', 'event', 'styles', 'toc', 'numbers', 'wrap', 'sources', 'review', 'draft', 'final')
        path = '/api/courses/wordcraft'
        public = self.get(path)
        self.assertFalse(public['student'])
        self.assertEqual([len(g['items']) for g in public['groups']], [4] * 5)
        order = [item['id'] for group in public['groups'] for item in group['items']]
        self.assertEqual(order[:len(video_lessons)], ['wordcraft:' + slug for slug in video_lessons])
        for group in public['groups']:
            for item in group['items']:
                with self.client.open(self.base + public['path'] + item['page']) as response:
                    html = response.read().decode()
                    self.assertIn(item['title'], html)
                    self.assertIn('data-course="wordcraft"', html)
                    if item['id'].split(':')[-1] in video_lessons:
                        slug = item['id'].split(':')[1]
                        self.assertLess(html.index('<video '), html.index('id="steps"'))
                        self.assertIn(f'src="assets/{slug}/{slug}.mp4"', html)
                        self.assertIn(f'src="assets/{slug}/{slug}.vtt"', html)
                        self.assertIn('/js/solidcraft/film.js', html)
                        self.assertEqual(html.count('data-start="'), 6)
                        self.assertEqual(html.count('data-film-chapter="'), 6)
                        self.assertNotIn('wc-locate', html)
        for slug in video_lessons:
            base = self.base + public['path'] + f'assets/{slug}/'
            video = base + slug + '.mp4'
            with self.client.open(urllib.request.Request(video, headers={'Range': 'bytes=0-63'})) as response:
                self.assertEqual(response.status, 206)
                self.assertEqual(response.headers.get_content_type(), 'video/mp4')
                self.assertIn(b'ftyp', response.read())
            for asset in ('poster.jpg', slug + '.vtt', 'example.docx'):
                with self.client.open(base + asset) as response:
                    self.assertEqual(response.read(), (ROOT / 'lessons/wordcraft/assets' / slug / asset).read_bytes())
        review = self.base + public['path'] + 'assets/review/'
        for filename in ('marked.docx', 'example.docx'):
            with self.client.open(review + filename) as response:
                with zipfile.ZipFile(io.BytesIO(response.read())) as archive:
                    doc = ElementTree.fromstring(archive.read('word/document.xml'))
                    if filename == 'marked.docx':
                        comments = ElementTree.fromstring(archive.read('word/comments.xml'))
                        self.assertIn('В каком зале?', ''.join(comments.itertext()))
                        self.assertEqual(len(doc.findall('.//{*}commentReference')), 1)
                        self.assertEqual([''.join(n.itertext()).strip() for n in doc.findall('.//{*}ins')],
                                         ['19:00', 'синем'])
                        self.assertEqual(doc.findtext('.//{*}delText'), '15:00')
                    else:
                        for tag in ('ins', 'del', 'commentReference'):
                            self.assertIsNone(doc.find('.//{*}' + tag))
                        self.assertNotIn('word/comments.xml', archive.namelist())
                        self.assertIn('в пятницу в 15:00', ''.join(doc.itertext()))
                        self.assertIn('в синем зале', ''.join(doc.itertext()))
        with self.client.open(self.base + public['path'] + 'assets/edit.docx') as response:
            self.assertTrue(zipfile.is_zipfile(io.BytesIO(response.read())))
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.get('/api/courses/photocraft')
        self.assertEqual(error.exception.code, 401)
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {
            'first':'Тест', 'last':'Автор', 'birth':'2016-01-01'
        }, admin['csrf'])
        for index, group in enumerate(public['groups']):
            for item in group['items']:
                mark = {'id':student['id'], 'item':item['id'], 'checked':True}
                result = self.post('/api/admin/progress-mark', mark, admin['csrf'])
                self.assertEqual(result['earned'], index + (item == group['items'][-1]))
        self.assertEqual(self.post('/api/admin/progress-mark', mark, admin['csrf'])['earned'], 5)
        self.post('/api/logout', {}, admin['csrf'])
        session = self.login(student['code'])
        self.post('/api/activity', {'kind':'lesson', 'course':'wordcraft',
                  'detail':'Открыт урок: Первая записка'}, session['csrf'])
        course = self.get(path)
        self.assertTrue(course['student'])
        self.assertTrue(course['groups'][0]['items'][0]['opened'])
        self.assertFalse(course['groups'][0]['items'][1]['opened'])
        self.assertTrue(all(g['reward']['credited'] for g in course['groups']))
        results = self.get('/api/my-results')
        self.assertEqual(results['tokens']['earned'], 5)
        profile = next(s for s in results['teacher_progress']['sections'] if s['id'] == 'wordcraft')
        self.assertEqual(profile['groups'], course['groups'])
        self.post('/api/logout', {}, session['csrf'])
        self.assertEqual(self.get(path), public)

    def test_photocraft_course(self):
        subprocess.run([sys.executable, 'scripts/build_photocraft.py', '--check'], cwd=ROOT, check=True)
        path = '/api/courses/photocraft'
        video = '/lessons/photocraft/assets/robby-lesson.mp4'
        intro_video = '/lessons/photocraft/assets/interface-lesson.mp4'
        for url, status in [(path, 401), ('/lessons/photocraft/assets/robby.pcraft', 403),
                            (video, 403), (intro_video, 403),
                            ('/lessons/photocraft/assets/palette-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/light-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/mask-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/collage-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/selection-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/lasso-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/wand-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/crop-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/retouch-lesson.mp4', 403),
                            ('/lessons/photocraft/assets/brush-lesson.mp4', 403)]:
            with self.assertRaises(urllib.error.HTTPError) as error:
                self.get(url)
            self.assertEqual(error.exception.code, status)
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {
            'first':'Тест', 'last':'Фотограф', 'birth':'2016-01-01'
        }, admin['csrf'])
        course = self.get(path)
        self.assertEqual([len(g['items']) for g in course['groups']], [4, 5, 6, 3, 4])
        intro = course['groups'][0]['orientation']
        self.assertEqual(intro['page'], 'interface.html')
        with self.client.open(self.base + course['path'] + intro['page']) as response:
            html = response.read().decode()
            self.assertIn(intro['title'], html)
            self.assertIn('src="assets/interface-lesson.mp4"', html)
            self.assertEqual(html.count('data-time="'), 5)
        for index, group in enumerate(course['groups']):
            for item in group['items']:
                with self.client.open(self.base + course['path'] + item['page']) as response:
                    html = response.read().decode()
                self.assertIn(item['title'], html)
                self.assertIn('data-course="photocraft"', html)
                self.assertGreaterEqual(html.count('class="model-card step"'), 5)
                if item['page'] == 'index.html':
                    self.assertIn('src="assets/robby-lesson.mp4"', html)
                    self.assertEqual(html.count('data-time="'), 7)
                elif item['page'] in ('palette.html', 'light.html', 'mask.html', 'collage.html',
                                     'selection.html', 'lasso.html', 'wand.html', 'crop.html',
                                     'retouch.html', 'brush.html'):
                    name = Path(item['page']).stem
                    self.assertIn(f'src="assets/{name}-lesson.mp4"', html)
                    self.assertIn(f'src="assets/{name}-lesson.vtt"', html)
                    self.assertEqual(html.count('data-time="'), 5)
                else:
                    self.assertNotIn('<video ', html)
                result = self.post('/api/admin/progress-mark', {
                    'id':student['id'], 'item':item['id'], 'checked':True
                }, admin['csrf'])
                self.assertEqual(result['earned'], index + (item == group['items'][-1]))
        self.post('/api/logout', {}, admin['csrf'])
        session = self.login(student['code'])
        self.post('/api/activity', {'kind':'lesson', 'course':'photocraft', 'detail':'Робби'}, session['csrf'])
        self.assertTrue(all(g['reward']['credited'] for g in self.get(path)['groups']))
        self.assertEqual(self.get('/api/my-results')['tokens']['earned'], 5)
        with self.client.open(self.base + course['path'] + 'assets/robby.pcraft') as response:
            self.assertEqual(response.read(), (ROOT/'lessons/photocraft/assets/robby.pcraft').read_bytes())
        clip = ROOT / video.lstrip('/')
        request = urllib.request.Request(self.base + video, headers={'Range': 'bytes=128-255'})
        with self.client.open(request) as response, clip.open('rb') as source:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.headers.get_content_type(), 'video/mp4')
            self.assertEqual(response.headers['Content-Range'], f'bytes 128-255/{clip.stat().st_size}')
            source.seek(128)
            self.assertEqual(response.read(), source.read(128))

    def test_solidcraft_rewards_and_visibility(self):
        path = '/api/courses/solidcraft'
        for model in ('plate', 'spacer', 'bracket', 'rounding', 'flange', 'vase', 'box', 'tag', 'lid', 'wheel', 'hinge', 'tray', 'frame', 'axle', 'retainer', 'chassis'):
            with self.assertRaises(urllib.error.HTTPError) as error:
                self.get(f'/lessons/solidcraft/assets/{model}-lesson.mp4')
            self.assertEqual(error.exception.code, 403)
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.get(path)
        self.assertEqual(error.exception.code, 401)
        admin = self.login(self.admin_code, True)
        def create(name):
            return self.post('/api/admin/create', {
                'first':'Тест', 'last':name, 'birth':'2016-01-01'
            }, admin['csrf'])
        student, other = create('Первый'), create('Второй')
        def mark(item, checked=True):
            return self.post('/api/admin/progress-mark', {
                'id':student['id'], 'item':item['id'], 'checked':checked
            }, admin['csrf'])['earned']

        course = self.get(path)
        self.assertEqual([g['id'] for g in course['groups']], ['tools','assemblies','project'])
        for earned,group in enumerate(course['groups']):
            self.assertEqual(group['reward']['tokens'], 1)
            for item in group['items'][:-1]:
                self.assertEqual(mark(item), earned)
            last = group['items'][-1]
            self.assertEqual(mark(last), earned + 1)
            self.assertEqual(mark(last), earned + 1)
            self.assertEqual(mark(last, False), earned)
            self.assertEqual(mark(last, False), earned)
            self.assertEqual(mark(last), earned + 1)

        self.post('/api/logout', {}, admin['csrf'])
        session = self.login(student['code'])
        result = self.get('/api/my-results')
        self.assertEqual(result['tokens']['earned'], 3)
        student_course = self.get(path)
        self.assertEqual(student_course, next(s for s in result['teacher_progress']['sections'] if s['id']=='solidcraft'))
        for group in student_course['groups']:
            self.assertEqual(group['reward']['credited'], 1)
            self.assertTrue(all(item['checked'] for item in group['items']))
        self.post('/api/logout', {}, session['csrf'])
        self.login(other['code'])
        self.assertEqual(self.get(path), course)

    def test_tag_preserves_previous_award(self):
        admin = self.login(self.admin_code, True)
        uid = self.post('/api/admin/create', {
            'first':'Тест', 'last':'Жетон', 'birth':'2016-01-01'
        }, admin['csrf'])['id']
        group = self.get('/api/courses/solidcraft')['groups'][0]
        self.assertEqual(group['items'][7]['id'], 'solidcraft:tag')
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db:
            db.executemany("INSERT INTO teacher_progress VALUES(?,?,1,0)",
                           [(uid, item['id']) for item in group['items'][:7]])
            db.execute("INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,1,'Семь работ',?,0)",
                       (uid,'adjust:' + group['reward']['id']))
        db.close()
        for checked in [False, True, True]:
            result = self.post('/api/admin/progress-mark', {
                'id':uid, 'item':'solidcraft:tag', 'checked':checked
            }, admin['csrf'])
            self.assertEqual(result['earned'], 1)

    def test_printing_resources(self):
        pdf = '/content/3d-print/theory/fdm-printing-mastery.pdf'
        self.assert_lesson_login('/lessons/printing/', '/lessons/printing/')
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.client.open(self.base + pdf)
        self.assertEqual(error.exception.code, 403)
        self.login(self.admin_code, True)
        with self.client.open(self.base + '/lessons/printing/') as response:
            self.assertIn(pdf, response.read().decode())
        with self.client.open(self.base + '/lessons/solidcraft/') as response:
            page = response.read().decode()
            self.assertNotIn('.pdf', page)
            self.assertIn('/lessons/printing/', page)
        request = urllib.request.Request(self.base+pdf,headers={'Range':'bytes=0-4'})
        with self.client.open(request) as response:
            self.assertEqual(response.read(), b'%PDF-')

    def test_solidcraft_generated_lessons(self):
        subprocess.run([sys.executable, "scripts/build_solidcraft.py", "--check"], cwd=ROOT, check=True)
        glossary = (ROOT/"lessons/solidcraft/tools/index.html").read_text(encoding="utf-8")
        tools = json.loads((ROOT/"server/solidcraft/tools/catalog.json").read_text(encoding="utf-8"))
        for key in tools:
            self.assertEqual(glossary.count(f'src="/lessons/solidcraft/assets/tools/{key}.svg"'), 1)
        for page in (ROOT/"lessons/solidcraft").glob("*.html"):
            html = page.read_text(encoding="utf-8")
            self.assertIn('href="tools/"', html)
            if page.name == "interface.html":
                self.assertIn('<video controls playsinline', html)
                self.assertIn('src="assets/interface.mp4"', html)
                self.assertIn('data-start="0"', html)
                self.assertNotIn('autoplay', html)
                continue
            if page.name == "project.html":
                self.assertIn('id="review"', html)
                self.assertIn('id="ideas"', html)
                self.assertNotIn('class="part-view"', html)
                self.assertNotIn('download>', html)
                continue
            self.assertIn('class="tool-route"', html)
            if page.name in ("index.html", "spacer.html", "bracket.html", "rounding.html", "flange.html", "vase.html", "box.html", "tag.html", "lid.html", "wheel.html", "hinge.html", "tray.html", "frame.html", "axle.html", "retainer.html", "chassis.html"):
                model = "plate" if page.name == "index.html" else page.stem
                self.assertIn(f'src="assets/{model}-lesson.mp4"', html)
                self.assertNotIn('<track ', html)
                self.assertNotIn('video-instruction', html)
                self.assertFalse((page.parent / f'assets/{model}-lesson.vtt').exists())
                self.assertEqual(html.count('data-start="'), 5)
                self.assertNotIn('autoplay', html)
            self.assertIn('class="inline-tool"', html)
            self.assertNotIn('[[tool:', html)
            self.assertIn('src="/js/solidcraft/workshop.js"', html)
            self.assertIn('class="part-view"', html)
            self.assertIn('id="review"', html)
            self.assertIn('id="practice"', html)
            self.assertIn('data-correct="true"', html)
            self.assertIn('data-correct="false"', html)

    def test_solidcraft_pages_match_catalog(self):
        catalog = json.loads((ROOT/'server/progress-catalog.json').read_text(encoding='utf-8'))
        course = next(s for s in catalog['sections'] if s['id']=='solidcraft')
        folder = ROOT/course['path'].strip('/')
        pages = []
        for group in course['groups']:
            self.assertTrue(group['items'])
            if group['id'] == 'project':
                self.assertEqual(group['page'], 'project.html')
                pages.append(group['page'])
            for item in group['items']:
                self.assertNotIn('tokens',item)
                self.assertTrue(item['id'].startswith('solidcraft:'))
                if 'page' in item:
                    self.assertTrue(item['skill'])
                    pages.append(item['page'])
        self.assertEqual(pages[0], 'index.html')
        orientation = course['groups'][0]['orientation']['page']
        self.assertEqual(orientation, 'interface.html')
        self.assertNotIn(orientation, pages)
        pages.append(orientation)
        self.assertCountEqual(pages, [p.name for p in folder.glob('*.html')])
        for page in pages:
            html = (folder/page).read_text(encoding='utf-8')
            for marker in ('class="model-nav"', 'class="lesson-label"', 'class="lesson-pager"',
                           'src="/js/solidcraft-course.js"', 'id="lesson"'):
                self.assertEqual(html.count(marker), 1, (page,marker))

    def test_legacy_drafts_and_student_summary(self):
        admin = self.login(self.admin_code, True)
        users = [self.post('/api/admin/create', {
            'first':'Тест', 'last':name, 'birth':'2016-01-01'
        }, admin['csrf']) for name in ('Первый', 'Второй')]
        uid = users[0]['id']
        key = 'strings:sign'
        legacy = {'drafts':{key:'old'}, 'completed':[key]}
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db:
            db.execute("INSERT INTO progress VALUES(?,?,?,?)", (uid,'python',json.dumps(legacy),0))
            db.execute("INSERT INTO teacher_progress VALUES(?,?,1,0)", (uid,'py:strings:sign'))
        db.close()
        marked = self.post('/api/admin/progress-mark', {
            'id':uid, 'item':'stage:data', 'checked':True
        }, admin['csrf'])
        self.assertEqual(marked['earned'],1)
        first, second = self.get('/api/admin/users')['users']
        by_id = {row['id']:row for row in (first,second)}
        self.assertEqual(by_id[uid]['completed_count'],1)
        self.assertIsNotNone(by_id[uid]['last_activity'])
        self.assertEqual(by_id[users[1]['id']]['completed_count'],0)
        self.assertIsNone(by_id[users[1]['id']]['last_activity'])
        self.post('/api/logout', {}, admin['csrf'])
        student = self.login(users[0]['code'])
        change = {'kind':'python','payload':{'drafts':{key:'new'}}}
        response = self.post('/api/progress', change, student['csrf'])
        self.assertEqual(response['conflicts'][key],{'code':'old','version':0})
        change['versions'] = {key:0}
        self.post('/api/progress', change, student['csrf'])
        saved = self.get('/api/progress')['progress']['python']
        self.assertEqual(saved['drafts'][key],'new')
        self.assertEqual(saved['completed'],[key])

    def test_draft_conflicts_and_monotonic_progress(self):
        admin = self.login(self.admin_code, True)
        user = self.post('/api/admin/create', {'first':'Тест','last':'Версии','birth':'2016-01-01'}, admin['csrf'])
        self.post('/api/logout', {}, admin['csrf'])
        student = self.login(user['code'])

        def save(done, drafts, versions=None):
            return self.post('/api/progress', {
                'kind':'python', 'payload':{'completed':done,'drafts':drafts},
                'versions':versions or {}
            }, student['csrf'])

        a, b = 'strings:sign', 'strings:divider'
        first = save([a], {a:'one'})
        self.assertEqual(first['versions'], {a:1})
        self.assertEqual(save([a], {a:'one'}), first)  # retry after a lost response
        save([], {})
        stale = save([b], {a:'stale',b:'other'}, {a:0,b:0})
        self.assertEqual(stale['conflicts'], {a:{'version':1,'code':'one'}})
        current = self.get('/api/progress')['progress']['python']
        self.assertEqual(current['drafts'], {a:'one', b:'other'})
        self.assertEqual(set(current['completed']), {a,b})
        self.assertEqual(save([], {a:'chosen'}, {a:1})['versions'], {a:2})
        self.assertEqual(save([], {a:'old'}, {a:1})['conflicts'][a]['code'], 'chosen')
        with self.assertRaises(urllib.error.HTTPError) as error:
            save(['strings:length'], {a:'x'*15001}, {a:2})
        self.assertEqual(error.exception.code, 400)
        self.post('/api/logout', {}, student['csrf'])
        self.login(self.admin_code, True)
        result = self.get('/api/admin/activity/'+user['id'])
        self.assertEqual(result['python_lessons'][0]['done'], 2)
        self.assertEqual(len([e for e in result['events'] if e['kind']=='python']), 2)
        self.assertEqual(result['tokens']['earned'], 0)

    @unittest.skipUnless(shutil.which("node"), "Node.js required to check generated course")
    def test_generated_course_is_current(self):
        subprocess.run(["node", "scripts/build-course.mjs", "--check"], cwd=ROOT, check=True)

    def test_catalog_matches_python_course(self):
        catalog = json.loads((ROOT / 'server/progress-catalog.json').read_text(encoding='utf-8'))
        lessons = json.loads((ROOT / 'server/python-lessons.json').read_text(encoding='utf-8-sig'))
        self.assertEqual(next(s['course'] for s in catalog['sections'] if s['id']=='python'), 'python')
        groups, lessons = lessons['groups'], lessons['lessons']
        self.assertEqual([lesson for group in groups for lesson in group['lesson_ids']], [x['id'] for x in lessons])
        ids = [item['id'] for section in catalog['sections'] for group in section.get('groups', []) for item in group.get('items', [])]
        self.assertEqual(len(ids), len(set(ids)))

    def test_existing_python_award_is_migrated(self):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {'first':'Тест', 'last':'Миграция', 'birth':'2016-05-01'}, admin['csrf'])
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db:
            db.execute("INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,1,'Старая награда','python:strings',?)", (student['id'],int(time.time())))
            db.execute("DELETE FROM settings WHERE key='teacher_progress_migrated_v1'")
        db.close()
        subprocess.run([sys.executable, str(ROOT / 'server/portal.py'), '--init-admin'], env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        activity = self.get('/api/admin/activity/' + student['id'])
        self.assertEqual(activity['tokens']['earned'], 1)
        self.post('/api/admin/progress-mark', {'id':student['id'], 'item':'stage:data', 'checked':True}, admin['csrf'])
        self.assertEqual(self.get('/api/admin/activity/' + student['id'])['tokens']['earned'], 2)

    def test_scratch_rewards_migrated_once(self):
        admin = self.login(self.admin_code, True)
        student = self.post('/api/admin/create', {'first':'Тест', 'last':'Скретч', 'birth':'2016-05-01'}, admin['csrf'])
        db = sqlite3.connect(Path(self.tmp.name) / 'portal.sqlite3')
        with db:
            db.execute("INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,2,'Старая игра','adjust:scratch:own',?)", (student['id'],int(time.time())))
            db.execute("INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,1,'Презентация','adjust:scratch:slides',?)", (student['id'],int(time.time())))
            db.execute("DELETE FROM settings WHERE key='scratch_rewards_v2'")
        db.close()
        for _ in range(2):
            subprocess.run([sys.executable, str(ROOT / 'server/portal.py'), '--init-admin'], env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.assertEqual(self.get('/api/admin/activity/' + student['id'])['tokens']['earned'], 1)


if __name__ == '__main__': unittest.main()
