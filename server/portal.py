#!/usr/bin/env python3
"""RoboSite local portal. Keep ROBOSITE_DATA outside the web root."""

import argparse
import getpass
import hmac
import json
import mimetypes
import os
import re
import secrets
import sys
import time
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, urlencode, urlsplit

from auth import admin_hash, digest, login
from catalog import load
from database import DATA, ROOT, connect, initialise
from leaderboard import leaderboard
from progress import manual_course, save_progress, teacher_items
from rewards import totals_for
from students import AVATARS, COLLECTIONS, EFFECTS, admin, calendar_month, list_students, public_user, update_profile
from typing_challenge import handle_typing
from scratch_projects import MATERIALS, scratch

mimetypes.add_type("image/webp", ".webp")

# Keep published step IDs stable. Add a new ID only for new or changed guidance.
PYTHON_GUIDE = load("python-guide.json")
GUIDE_IDS = {step["id"] for step in PYTHON_GUIDE}


def seen_steps(db, uid):
    rows = db.execute("SELECT step FROM guide_seen WHERE user_id=?", (uid,))
    return [row["step"] for row in rows if row["step"] in GUIDE_IDS]


PROTECTED = (
    "/lessons/scratch/",
    "/lessons/python/",
    "/lessons/lego/",
    "/lessons/solidcraft/",
    "/lessons/photocraft/",
    "/lessons/print3d/",
    "/lessons/printing/",
    "/content/",
    "/js/python/",
    "/assets/video/",
)

# Scratch's sandboxed iframe has an opaque origin and may not send the portal
# session cookie. These are public library scripts, not project data.
SCRATCH_SANDBOX_SCRIPT = re.compile(
    r"/static/assets/(?:runner|measure-svg|paper-core\.min|paper-import)\.[0-9a-f]{20}\.js"
)


class Handler(BaseHTTPRequestHandler):
    server_version = "RoboSite"

    def send_common(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")

    def reply(self, status, payload, headers=None):
        transaction = getattr(self, "_transaction_db", None)
        if transaction is not None:
            transaction.commit()
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_common()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def session(self, db):
        try:
            jar = cookies.SimpleCookie(self.headers.get("Cookie", ""))
            token = jar["robo_session"].value
        except (KeyError, cookies.CookieError):
            return None
        row = db.execute(
            "SELECT s.*, u.active FROM sessions s LEFT JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires>?",
            (digest(token), int(time.time())),
        ).fetchone()
        if not row or (row["role"] == "student" and not row["active"]):
            return None
        return row

    def cookie(self, token, age):
        secure = "; Secure" if os.environ.get("ROBOSITE_HTTPS") == "1" else ""
        return f"robo_session={token}; Path=/; Max-Age={age}; HttpOnly; SameSite=Lax{secure}"

    def body_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length < 0 or length > 1600000:
            raise ValueError("Размер запроса слишком велик.")
        obj = json.loads(self.rfile.read(length) or b"{}")
        if not isinstance(obj, dict):
            raise TypeError("Некорректный запрос.")
        return obj

    def write_allowed(self, session):
        origin = self.headers.get("Origin")
        expected = os.environ.get("ROBOSITE_ORIGIN", f"http://{self.headers.get('Host', '')}")
        if origin != expected:
            return False
        return not session or hmac.compare_digest(self.headers.get("X-CSRF-Token", ""), session["csrf"])

    def do_GET(self):
        import posixpath
        from urllib.parse import unquote

        request = urlsplit(self.path)
        path = unquote(request.path)
        if "\\" in path or "\x00" in path:
            return self.send_error(404)
        trailing = path.endswith("/")
        path = posixpath.normpath("/" + path.lstrip("/"))
        scratch_sandbox_script = bool(SCRATCH_SANDBOX_SCRIPT.fullmatch(path))
        # Standalone Scratch uses root-relative URLs for worker bundles and icons.
        if path.startswith(("/chunks/", "/static/")) or path == "/extension-worker.js":
            path = "/lessons/scratch/gui" + path
        if trailing and path != "/":
            path += "/"
        with connect() as db:
            session = self.session(db)
            if path == "/api/scratch":
                return scratch(self, db, session, request.query)
            if path == "/api/session":
                result = (
                    {"role": session["role"], "csrf": session["csrf"], "expires": session["expires"]}
                    if session
                    else {"role": "guest"}
                )
                if session and session["role"] == "student":
                    result["scratch_welcome_seen"] = bool(db.execute(
                        "SELECT 1 FROM guide_seen WHERE user_id=? AND step='scratch-welcome-v1'",
                        (session["user_id"],),
                    ).fetchone())
                    result["avatars"] = AVATARS
                    result["user"] = public_user(
                        db.execute("SELECT * FROM users WHERE id=?", (session["user_id"],)).fetchone()
                    )
                return self.reply(200, result)
            if path.startswith("/api/courses/"):
                course_id = path.removeprefix("/api/courses/")
                if not session and course_id != "wordcraft":
                    return self.reply(401, {"error": "Войдите в профиль."})
                course = manual_course(db, session["user_id"] if session else None, course_id)
                if not course:
                    return self.reply(404, {"error": "Курс не найден."})
                if course_id == "wordcraft":
                    course["student"] = bool(session and session["role"] == "student")
                return self.reply(200, course)
            if path == "/api/leaderboard":
                return leaderboard(self, db)
            if path.startswith("/api/admin/calendar/"):
                if not session or session["role"] != "admin":
                    return self.reply(403, {"error": "Требуется вход администратора."})
                try:
                    data = calendar_month(db, path.removeprefix("/api/admin/calendar/"))
                except ValueError:
                    return self.reply(400, {"error": "Укажите месяц в формате ГГГГ-ММ."})
                return self.reply(200, data)
            if path == "/api/admin/users":
                if not session or session["role"] != "admin":
                    return self.reply(403, {"error": "Требуется вход администратора."})
                return self.reply(200, {"users": list_students(db)})
            if path.startswith("/api/admin/activity/"):
                if not session or session["role"] != "admin":
                    return self.reply(403, {"error": "Требуется вход администратора."})
                uid = path.rsplit("/", 1)[-1]
                events = db.execute(
                    "SELECT kind,detail,created FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 100",
                    (uid,),
                ).fetchall()
                progress = db.execute(
                    "SELECT kind,payload,updated FROM progress WHERE user_id=?", (uid,)
                ).fetchall()
                results = db.execute(
                    "SELECT id,language,difficulty,chars,elapsed,cpm,created,visible,accuracy FROM typing_results WHERE user_id=? ORDER BY created DESC LIMIT 50",
                    (uid,),
                ).fetchall()
                ledger = db.execute(
                    "SELECT amount,reason,source,created FROM token_ledger WHERE user_id=? ORDER BY id DESC LIMIT 100",
                    (uid,),
                ).fetchall()
                totals = totals_for(db, uid)
                catalog = teacher_items(db, uid)
                lessons = [
                    lesson
                    for section in catalog["sections"]
                    if section["id"] == "python"
                    for group in section["groups"]
                    for lesson in group["lessons"]
                ]
                return self.reply(
                    200,
                    {
                        "events": [dict(x) for x in events],
                        "progress": [dict(x) for x in progress],
                        "typing_results": [dict(x) for x in results],
                        "tokens": dict(totals),
                        "ledger": [dict(x) for x in ledger],
                        "teacher_progress": catalog,
                        "python_lessons": lessons,
                    },
                )
            if path == "/api/progress":
                if not session or session["role"] != "student":
                    return self.reply(401, {"error": "Войдите в профиль."})
                rows = db.execute(
                    "SELECT kind,payload FROM progress WHERE user_id=?", (session["user_id"],)
                ).fetchall()
                return self.reply(200, {
                    "progress": {r["kind"]: json.loads(r["payload"]) for r in rows},
                    "python_guide": {"steps": PYTHON_GUIDE, "seen": seen_steps(db, session["user_id"])},
                })
            if path == "/api/my-results":
                if not session or session["role"] != "student":
                    return self.reply(401, {"error": "Войдите в профиль."})
                uid = session["user_id"]
                results = db.execute(
                    "SELECT language,difficulty,cpm,created,visible,accuracy FROM typing_results WHERE user_id=? ORDER BY created DESC LIMIT 20",
                    (uid,),
                ).fetchall()
                totals = totals_for(db, uid)
                extra = db.execute(
                    "SELECT amount,reason,created FROM token_ledger WHERE user_id=? AND source='teacher' AND amount>0 ORDER BY id DESC LIMIT 100",
                    (uid,),
                ).fetchall()
                return self.reply(
                    200,
                    {
                        "typing_results": [dict(row) for row in results],
                        "tokens": dict(totals),
                        "collections": COLLECTIONS, "effects": EFFECTS,
                        "extra_tokens": [dict(row) for row in extra],
                        "teacher_progress": teacher_items(db, uid),
                        "python_guide": {"seen": len(seen_steps(db, uid)), "total": len(GUIDE_IDS)},
                    },
                )
            if path.startswith("/api/avatar/"):
                if not session:
                    return self.send_error(403)
                uid = path.rsplit("/", 1)[-1]
                if session["role"] != "admin" and session["user_id"] != uid:
                    return self.send_error(403)
                row = db.execute(
                    "SELECT avatar_data,avatar_type FROM users WHERE id=?", (uid,)
                ).fetchone()
                if not row or not row["avatar_data"]:
                    return self.send_error(404)
                self.send_response(200)
                self.send_common()
                self.send_header("Content-Type", row["avatar_type"])
                self.end_headers()
                self.wfile.write(row["avatar_data"])
                return
            if (
                any(path == prefix.rstrip("/") or path.startswith(prefix) for prefix in PROTECTED)
                and not session and not scratch_sandbox_script
            ):
                course_root = path.startswith("/lessons/") and path + "/" in PROTECTED
                if path.endswith((".html", "/")) or course_root:
                    login = "/login.html"
                    if path.startswith("/lessons/"):
                        target = quote(path) + ("/" if course_root else "")
                        if request.query:
                            target += "?" + request.query
                        login += "?" + urlencode({"next": target})
                    self.send_response(303)
                    self.send_header("Location", login)
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    return
                return self.send_error(403)
            if path.startswith("/api/"):
                return self.reply(404, {"error": "Не найдено."})
            if path == "/lessons/wordcraft":
                self.send_response(301)
                self.send_header("Location", path + "/")
                self.end_headers()
                return
            if path == "/lessons/print3d" or path.startswith("/lessons/print3d/"):
                self.send_response(301)
                self.send_header("Location", path.replace("/lessons/print3d", "/lessons/solidcraft", 1))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            self.static(path)

    def static(self, path):
        from urllib.parse import unquote

        path = unquote(path)
        target = (ROOT / path.lstrip("/")).resolve()
        if target in (
            MATERIALS,
            ROOT / "content/scratch/lessons/03-arkanoid/Materials.zip",
            ROOT / "content/scratch/lessons/04-labyrinth/Materials.zip",
            ROOT / "content/scratch/lessons/05-basketball/Materials.zip",
            ROOT / "content/scratch/lessons/06-lava/Materials.zip",
        ):
            with connect() as db:
                session = self.session(db)
                if not session or session["role"] != "admin":
                    return self.send_error(403)
        if not target.is_relative_to(ROOT) or any(
            part.startswith(".") for part in target.relative_to(ROOT).parts
        ):
            return self.send_error(404)
        if target.is_dir():
            target = target / "index.html"
        if target.is_relative_to(ROOT / "server") or target.is_relative_to(ROOT / "deploy"):
            return self.send_error(404)
        if (
            not target.is_file()
            or target.suffix.lower() in (".sqlite3", ".sh", ".bat")
            or (target.suffix.lower() == ".py" and target != ROOT / "js" / "python" / "trace.py")
        ):
            return self.send_error(404)
        size = target.stat().st_size
        start, end = 0, size - 1
        status = 200
        requested = self.headers.get("Range")
        if requested:
            try:
                if not requested.startswith("bytes=") or "," in requested:
                    raise ValueError()
                left, right = requested[6:].split("-", 1)
                if not left:
                    length = int(right)
                    if length <= 0:
                        raise ValueError()
                    start = max(0, size - length)
                else:
                    start = int(left)
                    if right:
                        end = min(int(right), end)
                if start < 0 or start >= size or end < start:
                    raise ValueError()
                status = 206
            except ValueError:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
        length = max(0, end - start + 1)
        self.send_response(status)
        if target.is_relative_to(ROOT / "lessons/scratch/gui"):
            self.send_header("Cache-Control", "private, max-age=86400")
            self.send_header("X-Content-Type-Options", "nosniff")
        else:
            self.send_common()
        self.send_header(
            "Content-Type", mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        )
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        with target.open("rb") as f:
            f.seek(start)
            while length:
                chunk = f.read(min(length, 65536))
                if not chunk:
                    break
                self.wfile.write(chunk)
                length -= len(chunk)

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            data = None if path == "/api/scratch" else self.body_json()
            with connect() as db:
                self._transaction_db = db
                session = self.session(db)
                if not self.write_allowed(session):
                    return self.reply(403, {"error": "Запрос отклонён. Обновите страницу."})
                if path == "/api/login":
                    return login(self, db, data)
                if not session:
                    return self.reply(401, {"error": "Сессия завершена. Войдите снова."})
                if path == "/api/scratch":
                    return scratch(self, db, session)
                if path == "/api/logout":
                    db.execute("DELETE FROM sessions WHERE token_hash=?", (session["token_hash"],))
                    return self.reply(200, {"ok": True}, {"Set-Cookie": self.cookie("", 0)})
                if path.startswith("/api/admin/"):
                    if session["role"] != "admin":
                        return self.reply(403, {"error": "Требуется вход администратора."})
                    return admin(self, db, path, data)
                if session["role"] in ("student", "admin") and path in ("/api/typing/start", "/api/typing/finish"):
                    return handle_typing(self, db, path, data, session)
                if session["role"] != "student":
                    return self.reply(403, {"error": "Требуется профиль ученика."})
                if path == "/api/guide/seen":
                    step = data.get("step")
                    if not isinstance(step, str) or step not in GUIDE_IDS:
                        raise ValueError("Неизвестная подсказка.")
                    db.execute(
                        "INSERT OR IGNORE INTO guide_seen VALUES(?,?,?)",
                        (session["user_id"], step, int(time.time())),
                    )
                    return self.reply(200, {"ok": True})
                if path == "/api/profile":
                    update_profile(db, session["user_id"], data)
                    return self.reply(200, {"ok": True})
                if path == "/api/progress":
                    return self.reply(200, save_progress(db, session["user_id"], data))
                if path == "/api/activity":
                    kind = data.get("kind")
                    if kind not in ("lesson", "typing"):
                        raise ValueError("Неизвестный тип события.")
                    detail = str(data.get("detail", ""))[:200]
                    course = data.get("course") if kind == "lesson" else "typing"
                    if course not in (None, "start", "scratch", "python", "lego", "solidcraft", "photocraft", "wordcraft", "printing", "typing"):
                        raise ValueError("Неизвестный раздел.")
                    db.execute(
                        "INSERT INTO activity(user_id,kind,detail,created,course) VALUES(?,?,?,?,?)",
                        (session["user_id"], kind, detail, int(time.time()), course),
                    )
                    return self.reply(200, {"ok": True})
                return self.reply(404, {"error": "Не найдено."})
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            self._transaction_db = None
            return self.reply(400, {"error": str(exc) or "Некорректный запрос."})

    def log_message(self, fmt, *args):
        # Never log submitted codes or cookies.
        super().log_message(fmt, *args)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--init-admin", action="store_true")
    parser.add_argument("--set-admin", action="store_true")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()
    initialise()
    if args.set_admin:
        code = getpass.getpass("Новый код администратора: ")
        if len(code) < 12:
            sys.exit("Код должен содержать не менее 12 символов.")
        if code != getpass.getpass("Повторите код: "):
            sys.exit("Коды не совпали.")
        with connect() as db:
            db.execute(
                "INSERT INTO settings VALUES('admin_hash',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (admin_hash(code),),
            )
            db.execute("DELETE FROM sessions WHERE role='admin'")
        print("Код администратора обновлён. Активные сессии администратора закрыты.")
        return
    if args.init_admin:
        with connect() as db:
            if db.execute("SELECT 1 FROM settings WHERE key='admin_hash'").fetchone():
                sys.exit("Администратор уже создан. Существующий код не изменён.")
            code = secrets.token_urlsafe(24)
            db.execute("INSERT INTO settings VALUES('admin_hash',?)", (admin_hash(code),))
        print("Сохраните код администратора: " + code)
        return
    with connect() as db:
        if not db.execute("SELECT 1 FROM settings WHERE key='admin_hash'").fetchone():
            sys.exit("Сначала выполните: python server/portal.py --init-admin")
    print(f"RoboSite: http://127.0.0.1:{args.port}/ (данные: {DATA})", flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
