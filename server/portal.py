#!/usr/bin/env python3
"""RoboSite local portal. Keep ROBOSITE_DATA outside the web root."""
import argparse
import base64
import datetime as dt
import getpass
import hashlib
import hmac
import ipaddress
import itertools
import json
import mimetypes
import os
import secrets
import sqlite3
import sys
import time
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get('ROBOSITE_DATA', str(ROOT.parent / 'RoboSite-data'))).resolve()
DB = DATA / 'portal.sqlite3'
SECRET = DATA / 'secret.key'
ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
SESSION_LIFETIME = 7200
PROTECTED = ('/lessons/scratch/', '/lessons/python/', '/lessons/lego/', '/lessons/print3d/', '/content/', '/js/python/', '/assets/video/')

# Фрагменты составляются случайным образом в текст примерно на 200–300 символов.
CHALLENGE_PARTS = {
    'ru': {
        1: ['В мастерской ребята собирают робота и обсуждают, как он будет двигаться по дорожке.', 'Сначала команда проверяет колёса, затем помогает машине найти дорогу к яркой звезде.', 'Если робот повернул не туда, ученики спокойно исправляют команду и пробуют ещё раз.', 'После работы друзья показывают друг другу модели и рассказывают о своих открытиях.'],
        2: ['Робот-01 проехал 12 клеток по дорожке и нашёл 3 яркие звезды около синего домика.', 'Команда-7 собрала 24 детали, а затем проверила 2 мотора и 4 колеса своей модели.', 'На экране появился счёт = 15, когда маленький робот преодолел 5 сложных препятствий.', 'За 10 минут ребята построили мост длиной 30 клеток и запустили по нему 2 машины.'],
        3: ['Команда "Искра" выполнила задание №7 и получила 95% за точность своего робота!', 'В файле robot_01.txt записано: 12 + 8 = 20, а цена детали составляет $5.', 'Ученик спросил: "Готов?" Затем нажал Shift + 2 и ввёл robot@example.com.', 'Задание №3 выполнено на 100%! Имя проекта: robo_team_42, счёт = 15.']
    },
    'en': {
        1: ['In the workshop the children build a robot and discuss how it will move along a path.', 'First the team checks its wheels, then helps the machine find a bright and shining star.', 'If the robot takes a wrong turn, the pupils calmly fix the command and try it once again.', 'After the lesson the friends share their models and explain what they have discovered.'],
        2: ['Robot-01 travels 12 squares along the path and finds 3 stars beside the blue house.', 'Team-7 collects 24 blocks, checks 2 motors and attaches 4 wheels to its new machine.', 'The screen shows score = 15 after the little robot passes 5 difficult obstacles.', 'In 10 minutes the team builds a bridge 30 squares long and sends 2 cars across.'],
        3: ['Team "Spark" finished task #7 and achieved 95% accuracy with its small robot!', 'The file robot_01.txt says 12 + 8 = 20, and the price of one part is $5.', 'A student asked "Ready?" and typed robot@example.com by pressing Shift + 2.', 'Task #3 is 100% complete! The project name is robo_team_42 and the score = 15.']
    }
}


class ClosingConnection(sqlite3.Connection):
    def __exit__(self, *args):
        try: return super().__exit__(*args)
        finally: self.close()


def connect():
    db = sqlite3.connect(DB, timeout=15, factory=ClosingConnection)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    return db


def initialise():
    DATA.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not SECRET.exists():
        fd = os.open(SECRET, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'wb') as f:
            f.write(secrets.token_bytes(32))
    with connect() as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, first TEXT NOT NULL, last TEXT NOT NULL,
          middle TEXT NOT NULL DEFAULT '', birth TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT 'robot',
          avatar_data BLOB, avatar_type TEXT, about TEXT NOT NULL DEFAULT '', code_hash TEXT NOT NULL UNIQUE,
          active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, role TEXT NOT NULL, user_id TEXT,
          created INTEGER NOT NULL, expires INTEGER NOT NULL, csrf TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts (address TEXT NOT NULL, created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS attempts_time ON attempts(created);
        CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL,
          detail TEXT NOT NULL, created INTEGER NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS progress (user_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
          updated INTEGER NOT NULL, PRIMARY KEY(user_id, kind), FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS typing_challenges (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_hash TEXT NOT NULL,
          language TEXT NOT NULL, difficulty INTEGER NOT NULL, text TEXT NOT NULL, started REAL NOT NULL, used INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS typing_results (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, language TEXT NOT NULL,
          difficulty INTEGER NOT NULL, chars INTEGER NOT NULL, elapsed REAL NOT NULL, cpm INTEGER NOT NULL, created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS token_ledger (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL,
          reason TEXT NOT NULL, source TEXT NOT NULL, created INTEGER NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS teacher_progress (user_id TEXT NOT NULL, item TEXT NOT NULL, checked INTEGER NOT NULL,
          updated INTEGER NOT NULL, PRIMARY KEY(user_id,item), FOREIGN KEY(user_id) REFERENCES users(id));
        CREATE UNIQUE INDEX IF NOT EXISTS one_python_award ON token_ledger(user_id,source) WHERE source LIKE 'python:%';
        ''')
        columns = {row['name'] for row in db.execute('PRAGMA table_info(users)')}
        if 'code_cipher' not in columns:
            db.execute('ALTER TABLE users ADD COLUMN code_cipher TEXT')
        result_columns = {row['name'] for row in db.execute('PRAGMA table_info(typing_results)')}
        if 'visible' not in result_columns:
            db.execute('ALTER TABLE typing_results ADD COLUMN visible INTEGER NOT NULL DEFAULT 1')
        if 'accuracy' not in result_columns:
            db.execute('ALTER TABLE typing_results ADD COLUMN accuracy INTEGER')
        if not db.execute("SELECT 1 FROM settings WHERE key='teacher_progress_migrated_v1'").fetchone():
            manifest = json.loads((ROOT / 'server' / 'python-lessons.json').read_text(encoding='utf-8-sig'))
            groups = {'python:' + lesson['id']: ['py:' + lesson['id'] + ':' + item for item in lesson['exercises']] for lesson in manifest}
            for row in db.execute("SELECT user_id,source FROM token_ledger WHERE source LIKE 'python:%' AND amount>0").fetchall():
                group = groups.get(row['source'])
                if group:
                    db.executemany('INSERT OR IGNORE INTO teacher_progress(user_id,item,checked,updated) VALUES(?,?,1,?)', [(row['user_id'], item, int(time.time())) for item in group])
            db.execute("INSERT INTO settings VALUES('teacher_progress_migrated_v1','1')")
        if not db.execute("SELECT 1 FROM settings WHERE key='scratch_rewards_v2'").fetchone():
            for row in db.execute("SELECT DISTINCT user_id,source FROM token_ledger WHERE source IN ('adjust:scratch:own','adjust:scratch:slides','adjust:scratch:talk')").fetchall():
                total = db.execute('SELECT COALESCE(SUM(amount),0) FROM token_ledger WHERE user_id=? AND source=?', (row['user_id'], row['source'])).fetchone()[0]
                desired = min(max(total, 0), 1) if row['source'] == 'adjust:scratch:own' else 0
                if total != desired:
                    db.execute('INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,?,?,?,?)', (row['user_id'], desired-total, 'Изменение правил награды Scratch', row['source'], int(time.time())))
            db.execute("INSERT INTO settings VALUES('scratch_rewards_v2','1')")


def digest(value):
    return hmac.new(SECRET.read_bytes(), value.encode('utf-8'), hashlib.sha256).hexdigest()


def admin_hash(code, salt=None):
    salt = salt or secrets.token_bytes(16)
    derived = hashlib.scrypt(code.encode('utf-8'), salt=salt + SECRET.read_bytes(), n=16384, r=8, p=1, dklen=32)
    return 'scrypt$' + salt.hex() + '$' + derived.hex()


def verify_admin(code, stored):
    if not stored.startswith('scrypt$'):
        return hmac.compare_digest(stored, digest(code))
    try:
        _, salt, _ = stored.split('$')
        return hmac.compare_digest(stored, admin_hash(code, bytes.fromhex(salt)))
    except (ValueError, TypeError): return False


def encrypt_code(uid, code):
    key = hmac.new(SECRET.read_bytes(), b'robosite-student-code-encryption-v1', hashlib.sha256).digest()
    nonce = secrets.token_bytes(12)
    encrypted = AESGCM(key).encrypt(nonce, code.encode('ascii'), uid.encode('ascii'))
    return base64.urlsafe_b64encode(nonce + encrypted).decode('ascii')


def decrypt_code(uid, token):
    key = hmac.new(SECRET.read_bytes(), b'robosite-student-code-encryption-v1', hashlib.sha256).digest()
    raw = base64.urlsafe_b64decode(token)
    return AESGCM(key).decrypt(raw[:12], raw[12:], uid.encode('ascii')).decode('ascii')


def make_code():
    code = ''.join(secrets.choice(ALPHABET) for _ in range(8))
    return code[:4] + '-' + code[4:]


def normal_code(value):
    return str(value).strip().upper().replace('-', '').replace(' ', '')


def public_user(row):
    user = {k: row[k] for k in ('id', 'first', 'last', 'middle', 'birth', 'avatar', 'about')}
    birth = dt.date.fromisoformat(row['birth'])
    today = dt.date.today()
    user['age'] = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
    return user


def python_lessons(db, uid):
    manifest = json.loads((ROOT / 'server' / 'python-lessons.json').read_text(encoding='utf-8-sig'))
    saved = db.execute("SELECT payload FROM progress WHERE user_id=? AND kind='python'", (uid,)).fetchone()
    try:
        completed = set(json.loads(saved['payload']).get('completed', [])) if saved else set()
    except (ValueError, TypeError): completed = set()
    awarded = {row['source'] for row in db.execute("SELECT source FROM token_ledger WHERE user_id=? AND source LIKE 'python:%'", (uid,))}
    return [{'id': lesson['id'], 'title': lesson['title'],
             'completed': all(lesson['id'] + ':' + exercise in completed for exercise in lesson['exercises']),
             'done': sum(lesson['id'] + ':' + exercise in completed for exercise in lesson['exercises']),
             'total': len(lesson['exercises']),
             'awarded': 'python:' + lesson['id'] in awarded} for lesson in manifest]


def progress_catalog():
    return json.loads((ROOT / 'server' / 'progress-catalog.json').read_text(encoding='utf-8'))


def teacher_items(db, uid):
    checks = {r['item']: bool(r['checked']) for r in db.execute('SELECT item,checked FROM teacher_progress WHERE user_id=?', (uid,))}
    catalog = progress_catalog()
    lessons = {lesson['id']:lesson for lesson in python_lessons(db, uid)}
    for section in catalog['sections']:
        for group in section['groups']:
            for item in group.get('items', []): item['checked'] = checks.get(item['id'], False)
            if group.get('lesson_ids'):
                group['lessons'] = [lessons[lesson_id] for lesson_id in group['lesson_ids']]
                group['completed'] = all(lesson['completed'] for lesson in group['lessons'])
                group['checked'] = checks.get('stage:' + group['id'], False)
            reward = group.get('reward')
            if reward:
                reward['credited'] = db.execute('SELECT COALESCE(SUM(amount),0) FROM token_ledger WHERE user_id=? AND source IN (?,?)', (uid, reward['id'], 'adjust:' + reward['id'])).fetchone()[0]
    return catalog


class Handler(BaseHTTPRequestHandler):
    server_version = 'RoboSite'

    def send_common(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-store')

    def reply(self, status, payload, headers=None):
        transaction = getattr(self, '_transaction_db', None)
        if transaction is not None: transaction.commit()
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_common()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        for key, value in (headers or {}).items(): self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def session(self, db):
        try:
            jar = cookies.SimpleCookie(self.headers.get('Cookie', ''))
            token = jar['robo_session'].value
        except (KeyError, cookies.CookieError):
            return None
        row = db.execute('SELECT s.*, u.active FROM sessions s LEFT JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires>?', (digest(token), int(time.time()))).fetchone()
        if not row or (row['role'] == 'student' and not row['active']): return None
        return row

    def cookie(self, token, age):
        secure = '; Secure' if os.environ.get('ROBOSITE_HTTPS') == '1' else ''
        return f'robo_session={token}; Path=/; Max-Age={age}; HttpOnly; SameSite=Lax{secure}'

    def body_json(self):
        length = int(self.headers.get('Content-Length', '0'))
        if length < 0 or length > 1600000: raise ValueError('Размер запроса слишком велик.')
        obj = json.loads(self.rfile.read(length) or b'{}')
        if not isinstance(obj, dict): raise ValueError('Некорректный запрос.')
        return obj

    def write_allowed(self, session):
        origin = self.headers.get('Origin')
        expected = os.environ.get('ROBOSITE_ORIGIN', f'http://{self.headers.get("Host", "")}')
        if origin != expected: return False
        return not session or hmac.compare_digest(self.headers.get('X-CSRF-Token', ''), session['csrf'])

    def do_GET(self):
        from urllib.parse import unquote, parse_qs
        import posixpath
        path = unquote(urlsplit(self.path).path)
        if '\\' in path or '\x00' in path: return self.send_error(404)
        trailing = path.endswith('/')
        path = posixpath.normpath('/' + path.lstrip('/'))
        if trailing and path != '/': path += '/'
        with connect() as db:
            session = self.session(db)
            if path == '/api/session':
                result = {'role': session['role'], 'csrf': session['csrf'], 'expires': session['expires']} if session else {'role': 'guest'}
                if session and session['role'] == 'student':
                    result['user'] = public_user(db.execute('SELECT * FROM users WHERE id=?', (session['user_id'],)).fetchone())
                return self.reply(200, result)
            if path == '/api/leaderboard':
                query = parse_qs(urlsplit(self.path).query)
                lang = query.get('language', ['ru'])[0]
                try: difficulty = int(query.get('difficulty', ['1'])[0])
                except ValueError: return self.reply(400, {'error': 'Неверная сложность.'})
                if lang not in ('ru', 'en') or difficulty not in (1, 2, 3): return self.reply(400, {'error': 'Неверный фильтр.'})
                token_rows = db.execute('''SELECT u.first,u.last,u.avatar,SUM(CASE WHEN l.source='teacher' AND l.amount<0 THEN 0 ELSE l.amount END) AS earned
                    FROM users u JOIN token_ledger l ON l.user_id=u.id WHERE u.active=1 GROUP BY u.id
                    HAVING earned>0 ORDER BY earned DESC,u.last,u.first LIMIT 10''').fetchall()
                typing_rows = db.execute('''SELECT u.first,u.last,u.avatar,MAX(r.cpm) AS cpm FROM users u
                    JOIN typing_results r ON r.user_id=u.id WHERE u.active=1 AND r.visible=1 AND r.language=? AND r.difficulty=?
                    GROUP BY u.id ORDER BY cpm DESC,u.last,u.first LIMIT 10''', (lang, difficulty)).fetchall()
                def public_leader(row):
                    result = dict(row)
                    result['last'] = (result['last'].strip()[:1] + '.') if result['last'].strip() else ''
                    if result['avatar'] not in ('robot', 'cat', 'fox', 'panda', 'rocket', 'star', 'dragon', 'owl', 'alien', 'tiger'):
                        result['avatar'] = 'robot'
                    return result
                return self.reply(200, {'tokens':[public_leader(row) for row in token_rows], 'typing':[public_leader(row) for row in typing_rows]})
            if path == '/api/admin/users':
                if not session or session['role'] != 'admin': return self.reply(403, {'error': 'Требуется вход администратора.'})
                rows = db.execute('SELECT * FROM users ORDER BY last, first').fetchall()
                users = []
                for row in rows:
                    catalog = teacher_items(db, row['id'])
                    checks = [bool(group['checked']) for section in catalog['sections'] for group in section['groups'] if group.get('lesson_ids')]
                    checks += [bool(item['checked']) for section in catalog['sections'] for group in section['groups'] for item in group.get('items', [])]
                    last = db.execute('SELECT detail,created FROM activity WHERE user_id=? ORDER BY created DESC,id DESC LIMIT 1', (row['id'],)).fetchone()
                    users.append(public_user(row) | {'active': bool(row['active']), 'created': row['created'], 'completed_count': sum(checks), 'total_count': len(checks), 'last_activity': dict(last) if last else None})
                return self.reply(200, {'users': users})
            if path.startswith('/api/admin/activity/'):
                if not session or session['role'] != 'admin': return self.reply(403, {'error': 'Требуется вход администратора.'})
                uid = path.rsplit('/', 1)[-1]
                events = db.execute('SELECT kind,detail,created FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 100', (uid,)).fetchall()
                progress = db.execute('SELECT kind,payload,updated FROM progress WHERE user_id=?', (uid,)).fetchall()
                results = db.execute('SELECT id,language,difficulty,chars,elapsed,cpm,created,visible,accuracy FROM typing_results WHERE user_id=? ORDER BY created DESC LIMIT 50', (uid,)).fetchall()
                ledger = db.execute('SELECT amount,reason,source,created FROM token_ledger WHERE user_id=? ORDER BY id DESC LIMIT 100', (uid,)).fetchall()
                totals = db.execute("SELECT COALESCE(SUM(CASE WHEN source='teacher' AND amount<0 THEN 0 ELSE amount END),0) AS balance,COALESCE(SUM(CASE WHEN source='teacher' AND amount<0 THEN 0 ELSE amount END),0) AS earned FROM token_ledger WHERE user_id=?", (uid,)).fetchone()
                return self.reply(200, {'events': [dict(x) for x in events], 'progress': [dict(x) for x in progress], 'typing_results': [dict(x) for x in results], 'tokens': dict(totals), 'ledger': [dict(x) for x in ledger], 'teacher_progress': teacher_items(db, uid), 'python_lessons': python_lessons(db, uid)})
            if path == '/api/progress':
                if not session or session['role'] != 'student': return self.reply(401, {'error': 'Войдите в профиль.'})
                rows = db.execute('SELECT kind,payload FROM progress WHERE user_id=?', (session['user_id'],)).fetchall()
                return self.reply(200, {'progress': {r['kind']: json.loads(r['payload']) for r in rows}})
            if path == '/api/my-results':
                if not session or session['role'] != 'student': return self.reply(401, {'error': 'Войдите в профиль.'})
                uid = session['user_id']
                results = db.execute('SELECT language,difficulty,cpm,created,visible,accuracy FROM typing_results WHERE user_id=? ORDER BY created DESC LIMIT 20', (uid,)).fetchall()
                totals = db.execute("SELECT COALESCE(SUM(CASE WHEN source='teacher' AND amount<0 THEN 0 ELSE amount END),0) AS balance,COALESCE(SUM(CASE WHEN source='teacher' AND amount<0 THEN 0 ELSE amount END),0) AS earned FROM token_ledger WHERE user_id=?", (uid,)).fetchone()
                extra = db.execute("SELECT amount,reason,created FROM token_ledger WHERE user_id=? AND source='teacher' AND amount>0 ORDER BY id DESC LIMIT 100", (uid,)).fetchall()
                return self.reply(200, {'typing_results':[dict(row) for row in results], 'tokens':dict(totals), 'extra_tokens':[dict(row) for row in extra], 'teacher_progress':teacher_items(db, uid)})
            if path.startswith('/api/avatar/'):
                if not session: return self.send_error(403)
                uid = path.rsplit('/', 1)[-1]
                if session['role'] != 'admin' and session['user_id'] != uid: return self.send_error(403)
                row = db.execute('SELECT avatar_data,avatar_type FROM users WHERE id=?', (uid,)).fetchone()
                if not row or not row['avatar_data']: return self.send_error(404)
                self.send_response(200); self.send_common(); self.send_header('Content-Type', row['avatar_type']); self.end_headers(); self.wfile.write(row['avatar_data']); return
            if any(path == prefix.rstrip('/') or path.startswith(prefix) for prefix in PROTECTED) and not session:
                if path.endswith('.html') or path.endswith('/'):
                    self.send_response(303); self.send_header('Location', '/login.html'); self.send_header('Cache-Control', 'no-store'); self.end_headers(); return
                return self.send_error(403)
            if path.startswith('/api/'): return self.reply(404, {'error': 'Не найдено.'})
            self.static(path)

    def static(self, path):
        from urllib.parse import unquote
        path = unquote(path)
        target = (ROOT / path.lstrip('/')).resolve()
        if not target.is_relative_to(ROOT) or any(part.startswith('.') for part in target.relative_to(ROOT).parts): return self.send_error(404)
        if target.is_dir(): target = target / 'index.html'
        if target.is_relative_to(ROOT / 'server') or target.is_relative_to(ROOT / 'deploy'): return self.send_error(404)
        if not target.is_file() or target.suffix.lower() in ('.sqlite3', '.sh', '.bat') or (target.suffix.lower() == '.py' and target != ROOT / 'js' / 'python' / 'trace.py'): return self.send_error(404)
        size = target.stat().st_size
        start, end = 0, size - 1
        status = 200
        requested = self.headers.get('Range')
        if requested:
            try:
                if not requested.startswith('bytes=') or ',' in requested: raise ValueError()
                left, right = requested[6:].split('-', 1)
                if not left:
                    length = int(right)
                    if length <= 0: raise ValueError()
                    start = max(0, size - length)
                else:
                    start = int(left)
                    if right: end = min(int(right), end)
                if start < 0 or start >= size or end < start: raise ValueError()
                status = 206
            except ValueError:
                self.send_response(416); self.send_header('Content-Range', f'bytes */{size}'); self.end_headers(); return
        length = max(0, end - start + 1)
        self.send_response(status); self.send_common(); self.send_header('Content-Type', mimetypes.guess_type(str(target))[0] or 'application/octet-stream')
        self.send_header('Accept-Ranges', 'bytes'); self.send_header('Content-Length', str(length))
        if status == 206: self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        with target.open('rb') as f:
            f.seek(start)
            while length:
                chunk = f.read(min(length, 65536))
                if not chunk: break
                self.wfile.write(chunk); length -= len(chunk)

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            data = self.body_json()
            with connect() as db:
                self._transaction_db = db
                session = self.session(db)
                if not self.write_allowed(session): return self.reply(403, {'error': 'Запрос отклонён. Обновите страницу.'})
                if path == '/api/login': return self.login(db, data)
                if not session: return self.reply(401, {'error': 'Сессия завершена. Войдите снова.'})
                if path == '/api/logout':
                    db.execute('DELETE FROM sessions WHERE token_hash=?', (session['token_hash'],))
                    return self.reply(200, {'ok': True}, {'Set-Cookie': self.cookie('', 0)})
                if path.startswith('/api/admin/'):
                    if session['role'] != 'admin': return self.reply(403, {'error': 'Требуется вход администратора.'})
                    return self.admin(db, path, data)
                if session['role'] != 'student': return self.reply(403, {'error': 'Требуется профиль ученика.'})
                if path == '/api/typing/start':
                    language, difficulty = data.get('language'), data.get('difficulty')
                    if language not in CHALLENGE_PARTS or difficulty not in (1, 2, 3): raise ValueError('Выберите язык и сложность.')
                    parts = CHALLENGE_PARTS[language][difficulty]
                    previous = db.execute('SELECT text FROM typing_challenges WHERE user_id=? AND language=? AND difficulty=? ORDER BY started DESC LIMIT 1', (session['user_id'], language, difficulty)).fetchone()
                    candidates = [' '.join(choice) for choice in itertools.permutations(parts, 3)]
                    if previous: candidates = [text for text in candidates if text != previous['text']]
                    text = secrets.choice(candidates)
                    challenge_id = secrets.token_urlsafe(24)
                    db.execute('DELETE FROM typing_challenges WHERE user_id=? OR started<?', (session['user_id'], time.time() - 1800))
                    db.execute('INSERT INTO typing_challenges(id,user_id,session_hash,language,difficulty,text,started) VALUES(?,?,?,?,?,?,?)', (challenge_id, session['user_id'], session['token_hash'], language, difficulty, text, time.time()))
                    return self.reply(200, {'id': challenge_id, 'text': text})
                if path == '/api/typing/finish':
                    db.execute('BEGIN IMMEDIATE')
                    challenge = db.execute('SELECT * FROM typing_challenges WHERE id=? AND user_id=? AND session_hash=? AND used=0', (str(data.get('id', '')), session['user_id'], session['token_hash'])).fetchone()
                    if not challenge: return self.reply(409, {'error': 'Зачёт не найден или уже завершён. Начните заново.'})
                    elapsed = time.time() - challenge['started']
                    if elapsed < 5 or elapsed > 1800: return self.reply(400, {'error': 'Время зачёта недопустимо. Начните заново.'})
                    if data.get('text') != challenge['text']: raise ValueError('Исправьте ошибки, чтобы завершить зачёт.')
                    accuracy = data.get('accuracy')
                    if accuracy is not None and (type(accuracy) is not int or not 0 <= accuracy <= 100): raise ValueError('Некорректная точность.')
                    cpm = round(len(challenge['text']) * 60 / elapsed)
                    db.execute('UPDATE typing_challenges SET used=1 WHERE id=?', (challenge['id'],))
                    db.execute('INSERT INTO typing_results(user_id,language,difficulty,chars,elapsed,cpm,created,accuracy) VALUES(?,?,?,?,?,?,?,?)', (session['user_id'], challenge['language'], challenge['difficulty'], len(challenge['text']), elapsed, cpm, int(time.time()), accuracy))
                    db.execute('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', (session['user_id'], 'typing', f"Зачёт: {cpm} зн/мин, {challenge['language']}, сложность {challenge['difficulty']}", int(time.time())))
                    return self.reply(200, {'cpm': cpm, 'elapsed': round(elapsed, 1), 'chars': len(challenge['text'])})
                if path == '/api/profile':
                    avatar = data.get('avatar', 'robot')
                    if avatar not in ('robot', 'cat', 'fox', 'panda', 'rocket', 'star', 'dragon', 'owl', 'alien', 'tiger', 'uploaded'): raise ValueError('Выберите аватар.')
                    about = str(data.get('about', '')).strip()
                    if len(about) > 200: raise ValueError('Описание должно быть не длиннее 200 символов.')
                    db.execute('UPDATE users SET avatar=?,about=? WHERE id=?', (avatar, about, session['user_id']))
                    return self.reply(200, {'ok': True})
                if path == '/api/progress':
                    kind = data.get('kind')
                    if kind not in ('python', 'typing'): raise ValueError('Неизвестный тип прогресса.')
                    payload = data.get('payload')
                    if not isinstance(payload, dict): raise ValueError('Некорректный прогресс.')
                    encoded = json.dumps(payload, ensure_ascii=False)
                    if len(encoded) > 100000: raise ValueError('Размер прогресса слишком велик.')
                    if kind == 'python' and isinstance(payload.get('completed'), list):
                        previous = db.execute("SELECT payload FROM progress WHERE user_id=? AND kind='python'", (session['user_id'],)).fetchone()
                        old = set(json.loads(previous['payload']).get('completed', [])) if previous else set()
                        new = {x for x in payload['completed'] if isinstance(x, str)} - old
                        lessons = json.loads((ROOT / 'server' / 'python-lessons.json').read_text(encoding='utf-8-sig'))
                        for lesson in lessons:
                            keys = {lesson['id'] + ':' + exercise for exercise in lesson['exercises']}
                            count = len(new & keys)
                            if count:
                                detail = 'Python: выполнено заданий — ' + str(count) + ', урок «' + lesson['title'] + '»'
                                db.execute('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', (session['user_id'], 'python', detail, int(time.time())))
                    db.execute('INSERT INTO progress VALUES(?,?,?,?) ON CONFLICT(user_id,kind) DO UPDATE SET payload=excluded.payload,updated=excluded.updated', (session['user_id'], kind, encoded, int(time.time())))
                    return self.reply(200, {'ok': True})
                if path == '/api/activity':
                    kind = data.get('kind')
                    if kind not in ('lesson', 'typing', 'python'): raise ValueError('Неизвестный тип события.')
                    detail = str(data.get('detail', ''))[:200]
                    db.execute('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', (session['user_id'], kind, detail, int(time.time())))
                    return self.reply(200, {'ok': True})
                return self.reply(404, {'error': 'Не найдено.'})
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            self._transaction_db = None
            return self.reply(400, {'error': str(exc) or 'Некорректный запрос.'})

    def login(self, db, data):
        now = int(time.time())
        address = self.client_address[0]
        if os.environ.get('ROBOSITE_TRUST_PROXY') == '1' and ipaddress.ip_address(address).is_loopback:
            forwarded = self.headers.get('X-Forwarded-For', '').split(',')[-1].strip()
            try: address = str(ipaddress.ip_address(forwarded))
            except ValueError: pass
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM attempts WHERE created < ?', (now - 900,))
        count = db.execute('SELECT COUNT(*) FROM attempts WHERE address=?', (address,)).fetchone()[0]
        total = db.execute('SELECT COUNT(*) FROM attempts').fetchone()[0]
        if count >= 12 or total >= 300: return self.reply(429, {'error': 'Слишком много попыток. Попробуйте через 15 минут.'})
        code = str(data.get('code', ''))
        role = 'admin' if data.get('admin') is True else 'student'
        uid = None
        if role == 'admin':
            row = db.execute("SELECT value FROM settings WHERE key='admin_hash'").fetchone()
            ok = bool(row and verify_admin(code, row['value']))
        else:
            normalized = normal_code(code)
            row = db.execute('SELECT id FROM users WHERE code_hash=? AND active=1', (digest(normalized),)).fetchone() if len(normalized) == 8 else None
            ok = bool(row)
            if row: uid = row['id']
        if not ok:
            db.execute('INSERT INTO attempts VALUES(?,?)', (address, now))
            return self.reply(401, {'error': 'Код не подошёл.'})
        old = self.session(db)
        if old: db.execute('DELETE FROM sessions WHERE token_hash=?', (old['token_hash'],))
        token = secrets.token_urlsafe(32)
        csrf = secrets.token_urlsafe(24)
        db.execute('DELETE FROM sessions WHERE expires<=?', (now,))
        db.execute('INSERT INTO sessions VALUES(?,?,?,?,?,?)', (digest(token), role, uid, now, now + SESSION_LIFETIME, csrf))
        if uid: db.execute('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', (uid, 'login', 'Вход в профиль', now))
        return self.reply(200, {'ok': True, 'role': role}, {'Set-Cookie': self.cookie(token, SESSION_LIFETIME)})

    def admin(self, db, path, data):
        uid = str(data.get('id', ''))
        if path in ('/api/admin/create', '/api/admin/update'):
            first = str(data.get('first', '')).strip()
            last = str(data.get('last', '')).strip()
            middle = str(data.get('middle', '')).strip()
            birth = str(data.get('birth', ''))
            if not first or not last or any(len(x) > 80 for x in (first, last, middle)): raise ValueError('Укажите имя и фамилию (до 80 символов).')
            try: date = dt.date.fromisoformat(birth)
            except ValueError: raise ValueError('Укажите дату рождения.')
            if date > dt.date.today() or date.year < 1900: raise ValueError('Проверьте дату рождения.')
            for existing in db.execute('SELECT id,first,last,middle,birth FROM users'):
                if path == '/api/admin/update' and existing['id'] == uid: continue
                if (existing['first'].casefold(), existing['last'].casefold(), existing['middle'].casefold(), existing['birth']) == (first.casefold(), last.casefold(), middle.casefold(), birth):
                    raise ValueError('Ученик с такими данными уже существует.')
            if path == '/api/admin/update':
                if not db.execute('SELECT 1 FROM users WHERE id=?', (uid,)).fetchone(): return self.reply(404, {'error': 'Ученик не найден.'})
                db.execute('UPDATE users SET first=?,last=?,middle=?,birth=? WHERE id=?', (first,last,middle,birth,uid))
                return self.reply(200, {'ok': True})
            code = make_code()
            while db.execute('SELECT 1 FROM users WHERE code_hash=?', (digest(normal_code(code)),)).fetchone(): code = make_code()
            uid = secrets.token_hex(16)
            db.execute('INSERT INTO users(id,first,last,middle,birth,code_hash,code_cipher,created) VALUES(?,?,?,?,?,?,?,?)', (uid, first, last, middle, birth, digest(normal_code(code)), encrypt_code(uid, code), int(time.time())))
            return self.reply(201, {'id': uid, 'code': code})
        row = db.execute('SELECT id FROM users WHERE id=?', (uid,)).fetchone()
        if not row: return self.reply(404, {'error': 'Ученик не найден.'})
        if path == '/api/admin/progress-mark':
            item_id, checked = data.get('item'), data.get('checked')
            if type(checked) is not bool: raise ValueError('Некорректная отметка.')
            catalog = progress_catalog()
            matches = [(section, group, item) for section in catalog['sections'] for group in section['groups'] for item in group.get('items', []) if item['id'] == item_id]
            for section in catalog['sections']:
                for group in section['groups']:
                    if group.get('lesson_ids') and item_id == 'stage:' + group['id']:
                        matches.append((section, group, {'id':item_id, 'title':group['title']}))
            if len(matches) != 1: raise ValueError('Задание не найдено в каталоге.')
            section, group, item = matches[0]
            db.execute('BEGIN IMMEDIATE')
            previous = db.execute('SELECT checked FROM teacher_progress WHERE user_id=? AND item=?', (uid, item_id)).fetchone()
            db.execute('INSERT INTO teacher_progress VALUES(?,?,?,?) ON CONFLICT(user_id,item) DO UPDATE SET checked=excluded.checked,updated=excluded.updated', (uid, item_id, int(checked), int(time.time())))
            changed = (bool(previous['checked']) if previous else False) != checked
            if changed:
                detail = ('Преподаватель подтвердил: ' if checked else 'Преподаватель отменил: ') + section['title'] + ' · ' + item['title']
                db.execute('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', (uid, 'teacher', detail, int(time.time())))
            reward = group.get('reward') or ({'id':item['id'],'tokens':item['tokens']} if item.get('tokens') else None)
            if reward:
                required = [item] if group.get('lesson_ids') else (group['items'] if group.get('reward') else [item])
                completed = all(bool((db.execute('SELECT checked FROM teacher_progress WHERE user_id=? AND item=?', (uid, x['id'])).fetchone() or [0])[0]) for x in required)
                source = reward['id']
                existing = db.execute('SELECT COALESCE(SUM(amount),0) FROM token_ledger WHERE user_id=? AND source IN (?,?)', (uid, source, 'adjust:' + source)).fetchone()[0]
                delta = (reward['tokens'] if completed else 0) - existing
                if delta:
                    reason = ('Засчитано: ' if delta > 0 else 'Отменено: ') + section['title'] + ': ' + (group['title'] if group.get('reward') else item['title'])
                    db.execute('INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,?,?,?,?)', (uid, delta, reason, 'adjust:' + source, int(time.time())))
            return self.reply(200, {'ok': True})
        if path == '/api/admin/typing-status':
            result_id = data.get('result_id')
            if type(result_id) is not int: raise ValueError('Некорректный результат.')
            updated = db.execute('UPDATE typing_results SET visible=? WHERE id=? AND user_id=?', (1 if data.get('visible') is True else 0, result_id, uid))
            if not updated.rowcount: return self.reply(404, {'error': 'Результат не найден.'})
            return self.reply(200, {'ok': True})
        if path == '/api/admin/tokens':
            amount = data.get('amount')
            reason = str(data.get('reason', '')).strip()
            if type(amount) is not int or not 1 <= amount <= 1000 or not reason or len(reason) > 160: raise ValueError('Укажите количество от 1 до 1000 и причину.')
            db.execute('BEGIN IMMEDIATE')
            balance = db.execute("SELECT COALESCE(SUM(CASE WHEN source='teacher' AND amount<0 THEN 0 ELSE amount END),0) FROM token_ledger WHERE user_id=?", (uid,)).fetchone()[0]
            db.execute('INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,?,?,?,?)', (uid, amount, reason, 'teacher', int(time.time())))
            db.execute('INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)', (uid, 'teacher', 'Дополнительные токены: +' + str(amount) + ' · ' + reason, int(time.time())))
            return self.reply(200, {'ok': True, 'balance': balance + amount})
        if path == '/api/admin/reveal-code':
            code_cipher = db.execute('SELECT code_cipher FROM users WHERE id=?', (uid,)).fetchone()['code_cipher']
            if not code_cipher: return self.reply(409, {'error': 'Старый код нельзя показать. Выпустите новый код.'})
            return self.reply(200, {'code': decrypt_code(uid, code_cipher)})
        if path == '/api/admin/reset-code':
            code = make_code()
            while db.execute('SELECT 1 FROM users WHERE code_hash=?', (digest(normal_code(code)),)).fetchone(): code = make_code()
            db.execute('UPDATE users SET code_hash=?,code_cipher=? WHERE id=?', (digest(normal_code(code)), encrypt_code(uid, code), uid))
            db.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
            return self.reply(200, {'code': code})
        if path == '/api/admin/status':
            active = data.get('active') is True
            db.execute('UPDATE users SET active=? WHERE id=?', (int(active), uid))
            if not active: db.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
            return self.reply(200, {'ok': True})
        return self.reply(404, {'error': 'Не найдено.'})

    def log_message(self, fmt, *args):
        # Never log submitted codes or cookies.
        super().log_message(fmt, *args)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--init-admin', action='store_true')
    parser.add_argument('--set-admin', action='store_true')
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    initialise()
    if args.set_admin:
        code = getpass.getpass('Новый код администратора: ')
        if len(code) < 12: sys.exit('Код должен содержать не менее 12 символов.')
        if code != getpass.getpass('Повторите код: '): sys.exit('Коды не совпали.')
        with connect() as db:
            db.execute("INSERT INTO settings VALUES('admin_hash',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (admin_hash(code),))
            db.execute("DELETE FROM sessions WHERE role='admin'")
        print('Код администратора обновлён. Активные сессии администратора закрыты.')
        return
    if args.init_admin:
        with connect() as db:
            if db.execute("SELECT 1 FROM settings WHERE key='admin_hash'").fetchone():
                sys.exit('Администратор уже создан. Существующий код не изменён.')
            code = secrets.token_urlsafe(24)
            db.execute("INSERT INTO settings VALUES('admin_hash',?)", (admin_hash(code),))
        print('Сохраните код администратора: ' + code)
        return
    with connect() as db:
        if not db.execute("SELECT 1 FROM settings WHERE key='admin_hash'").fetchone():
            sys.exit('Сначала выполните: python server/portal.py --init-admin')
    print(f'RoboSite: http://127.0.0.1:{args.port}/ (данные: {DATA})', flush=True)
    ThreadingHTTPServer(('127.0.0.1', args.port), Handler).serve_forever()


if __name__ == '__main__': main()
