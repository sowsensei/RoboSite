"""Private Scratch workspaces. Metadata and SB3 revisions share one transaction."""
import base64
import io
import json
import secrets
import time
import zipfile
import zlib
from urllib.parse import parse_qsl

from rewards import mark_progress
from database import ROOT

LESSONS = {"geometry": "Geometry Dash", "flappy": "Flappy Bird", "arkanoid": "Arkanoid", "labyrinth": "Лабиринт", "basketball": "Баскетбол", "lava": "Пол — это лава!", "atelier": "Искра с нуля", "own": "Моя игра"}
MAX_FILE = 16 * 1024 * 1024
MATERIALS = ROOT / "content/scratch/lessons/02-flappy-bird/Materials.zip"
STAGES = {"Bird-lesson": "Рисунок птички", "art": "Небо и трубы", "wings": "Взмах крыла",
          "simple": "Падение", "gravity": "Гравитация", "edge": "Касание края",
          "one-pair": "Одна пара труб", "clones": "Клоны", "random": "Случайная высота",
          "restart": "Перезапуск", "Flight": "Готовая игра"}


def unpack(data):
    try:
        raw = base64.b64decode(data, validate=True)
        if len(raw) > MAX_FILE:
            raise ValueError()
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            files = archive.infolist()
            if len(files) > 2000 or sum(f.file_size for f in files) > 64 * 1024**2:
                raise ValueError()
            if archive.getinfo("project.json").file_size > 8 * 1024**2:
                raise ValueError()
            project = json.loads(archive.read("project.json"))
            if not isinstance(project, dict) or not isinstance(project.get("targets"), list):
                raise ValueError()
            if not any(isinstance(t, dict) and t.get("isStage") for t in project["targets"]):
                raise ValueError()
            if any(f.compress_type not in (0, 8) or f.flag_bits & 1 for f in files) or archive.testzip():
                raise ValueError()
        return raw
    except (ValueError, KeyError, TypeError, RuntimeError, EOFError, RecursionError, zipfile.BadZipFile, zlib.error):
        raise ValueError("Нужен корректный проект .sb3 до 16 МБ.") from None


def write_version(db, pid, revision, now, raw, preview, force):
    last = db.execute("SELECT max(created) FROM scratch_versions WHERE project=? AND checkpoint=1",
                      (pid,)).fetchone()[0]
    if force:
        db.execute("UPDATE scratch_versions SET checkpoint=1 WHERE project=?", (pid,))
    else:
        db.execute("DELETE FROM scratch_versions WHERE project=? AND checkpoint=0", (pid,))
    db.execute("INSERT INTO scratch_versions VALUES(?,?,?,?,?)",
               (pid, revision, now, force or not last or now-last >= 300, raw))
    db.execute("""DELETE FROM scratch_versions WHERE project=? AND version NOT IN
               (SELECT version FROM scratch_versions WHERE project=? ORDER BY version DESC LIMIT 11)""",
               (pid, pid))
    used = db.execute("""SELECT SUM(length(body)) FROM scratch_versions JOIN scratch_projects ON project=id
                       WHERE owner=(SELECT owner FROM scratch_projects WHERE id=?)""", (pid,)).fetchone()[0]
    if used > 512 * 1024**2:
        raise ValueError("Хранилище заполнено. Скачайте проект и попросите учителя освободить место.")
    db.execute("UPDATE scratch_projects SET revision=?,updated=?,preview=?,state='draft' WHERE id=?",
               (revision, now, preview, pid))


def scratch(handler, db, session, query=None):
    reply = handler.reply
    if not session:
        return reply(401, {"error": "Войдите снова."})
    teacher = session["role"] == "admin"
    reading = query is not None
    if reading:
        data = dict(parse_qsl(query))
    else:
        size = int(handler.headers.get("Content-Length", "0"))
        if not 0 < size <= 23 * 1024**2:
            raise ValueError("Проект слишком большой.")
        data = json.loads(handler.rfile.read(size))
        if not isinstance(data, dict):
            raise ValueError("Ошибка запроса.")
    pid = str(data.get("id", ""))
    action = str(data.get("action", ""))
    owner = str(data.get("owner", "")) if teacher else session["user_id"]
    now = int(time.time())
    raw = unpack(data["file"]) if not reading and "file" in data else None
    if not reading and "stage" in data:
        stage = str(data["stage"])
        if not teacher or stage not in STAGES or action not in ("create", "template"):
            raise ValueError("Этап недоступен.")
        with zipfile.ZipFile(MATERIALS) as archive:
            raw = archive.read(stage + ".sb3")
        data["lesson"] = "flappy"
    preview = data.get("preview", "")
    if not isinstance(preview, str) or len(preview) > 60000 or (preview and not preview.startswith("data:image/jpeg;base64,")):
        raise ValueError("Ошибка миниатюры.")
    db.execute("BEGIN" if reading else "BEGIN IMMEDIATE")
    if not reading and action in ("welcome", "editor-tour") and not teacher:
        step = "scratch-editor-v1" if action == "editor-tour" else "scratch-welcome-v1"
        db.execute("INSERT OR IGNORE INTO guide_seen VALUES(?,?,?)", (owner, step, now))
        return reply(200, {"ok": True})
    if reading and not pid:
        rows = db.execute("""SELECT id,owner,lesson,title,state,note,archived,revision,updated
                             FROM scratch_projects WHERE (owner=? OR ?) AND (archived=0 OR ?)
                             ORDER BY updated DESC""", (owner, teacher and not owner, teacher))
        return reply(200, {"projects": [dict(row) for row in rows], "stages": STAGES if teacher else {}})
    if not reading and action == "create":
        lesson = data.get("lesson") or None
        if not isinstance(lesson, str) or lesson not in LESSONS:
            raise ValueError("Нет такого урока.")
        if not db.execute("SELECT 1 FROM users WHERE id=?", (owner,)).fetchone():
            raise ValueError("Выберите ученика.")
        existing = db.execute("SELECT id FROM scratch_projects WHERE owner=? AND lesson=? AND archived=0",
                              (owner, lesson)).fetchone()
        if existing:
            if raw:
                raise ValueError("Проект уже есть. Откройте его для замены.")
            return reply(200, dict(existing))
        pid = secrets.token_hex(16)
        db.execute("INSERT INTO scratch_projects(id,owner,lesson,title,updated) VALUES(?,?,?,?,?)",
                   (pid, owner, lesson, LESSONS[lesson], now))
        if raw:
            write_version(db, pid, 1, now, raw, preview, True)
        return reply(200, {"id": pid})
    row = db.execute("SELECT * FROM scratch_projects WHERE id=?", (pid,)).fetchone()
    if not row or (not teacher and row["owner"] != owner):
        return reply(404, {"error": "Проект не найден."})
    if reading:
        if action == "file":
            version = str(data.get("version", ""))
            saved = db.execute("""SELECT body FROM scratch_versions WHERE project=? AND (version=? OR ?='')
                               ORDER BY version DESC LIMIT 1""", (pid, version, version)).fetchone()
            return reply(200, {"revision": row["revision"], "file": base64.b64encode(saved[0]).decode() if saved else ""})
        history = db.execute("SELECT version,created FROM scratch_versions WHERE project=? ORDER BY version DESC", (pid,))
        tour_seen = teacher or bool(db.execute(
            "SELECT 1 FROM guide_seen WHERE user_id=? AND step='scratch-editor-v1'", (owner,)
        ).fetchone())
        return reply(200, {**dict(row), "history": [dict(v) for v in history], "tour_seen": tour_seen})
    if data.get("revision") != row["revision"]:
        return reply(409, {"error": "Проект изменён в другой вкладке. Скачайте свою копию и обновите страницу."})
    revision = row["revision"] + 1
    if "stage" in data and row["lesson"] != "flappy":
        raise ValueError("Этап относится к другому уроку.")
    if row["archived"]:
        raise ValueError("Старая работа доступна только для чтения.")
    if action in ("restore", "save", "template"):
        if action == "restore":
            saved = db.execute("SELECT body FROM scratch_versions WHERE project=? AND version=?",
                               (pid, str(data.get("version")))).fetchone()
            raw = saved[0] if saved else None
        if not raw or (action == "template" and not teacher) or (action == "save" and teacher):
            raise ValueError("Недоступная операция.")
        if row["state"] == "submitted" and not teacher:
            raise ValueError("Сначала отзовите работу.")
        write_version(db, pid, revision, now, raw, preview, action != "save" or bool(data.get("manual")))
    elif teacher and action in ("accepted", "returned"):
        if row["state"] != "submitted":
            raise ValueError("Работа ещё не сдана.")
        if action == "accepted":
            mark_progress(db, row["owner"], {"item": "scratch:" + (row["lesson"] or "own"), "checked": True})
        db.execute("UPDATE scratch_projects SET state=?,note=? WHERE id=?",
                   (action, str(data.get("note", "")).strip()[:500], pid))
    elif not teacher and action in ("submit", "withdraw"):
        if not db.execute("SELECT 1 FROM scratch_versions WHERE project=?", (pid,)).fetchone():
            raise ValueError("Сначала сохраните проект.")
        db.execute("UPDATE scratch_projects SET state=? WHERE id=?", ("submitted" if action == "submit" else "draft", pid))
    else:
        raise ValueError("Недоступная операция.")
    db.execute("UPDATE scratch_projects SET revision=?,updated=? WHERE id=?", (revision, now, pid))
    return reply(200, {"revision": revision})
