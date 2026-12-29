import datetime as dt
import secrets
import time

from auth import decrypt_code, digest, encrypt_code, make_code, normal_code
from catalog import MARKS
from rewards import grant_extra, mark_progress, totals_for

AVATARS = {
    "robot": "Робот",
    "cat": "Кот",
    "fox": "Лиса",
    "panda": "Панда",
    "rocket": "Пилот",
    "star": "Звёздный герой",
    "dragon": "Дракон",
    "owl": "Сова",
    "alien": "Инопланетянин",
    "tiger": "Тигр",
}


MINECRAFT_UNLOCK = 5
TEKKEN_UNLOCK = 10
COLLECTIONS = {
    "Базовые": dict.fromkeys(AVATARS, 0),
    "Minecraft": dict.fromkeys(("steve", "alex", "creeper", "zombie", "villager", "enderman"), MINECRAFT_UNLOCK),
    "Tekken 8": dict.fromkeys(("jin", "king", "lili", "kazuya", "yoshimitsu", "heihachi"), TEKKEN_UNLOCK),
}
AVATARS.update({
    "steve": "Стив", "alex": "Алекс", "creeper": "Крипер", "zombie": "Зомби",
    "villager": "Житель", "enderman": "Эндермен", "jin": "Дзин", "king": "Кинг",
    "lili": "Лили", "kazuya": "Кадзуя", "yoshimitsu": "Ёсимицу", "heihachi": "Хэйхати",
})
EFFECTS = {
    "none": ("Без эффекта", 0),
    "neon": ("Неон", 2), "sparks": ("Искры", 2),
    "emerald": ("Изумруд", MINECRAFT_UNLOCK), "portal": ("Портал", MINECRAFT_UNLOCK),
    "storm": ("Молния", TEKKEN_UNLOCK), "rage": ("Ярость", TEKKEN_UNLOCK),
    "chroma": ("Хрома", 15), "legend": ("Легенда", 15),
}
AVATAR_COSTS = {key: cost for group in COLLECTIONS.values() for key, cost in group.items()}


def update_profile(db, uid, data):
    about = str(data.get("about", "")).strip()
    if len(about) > 200:
        raise ValueError("Описание должно быть не длиннее 200 символов.")
    if "avatar" in data or "effect" in data:
        row = db.execute("SELECT avatar,effect FROM users WHERE id=?", (uid,)).fetchone()
        avatar = data.get("avatar", row["avatar"])
        effect = data.get("effect", row["effect"])
        uploaded = avatar == "uploaded" and row["avatar"] == "uploaded"
        if not isinstance(avatar, str) or (avatar not in AVATARS and not uploaded):
            raise ValueError("Выберите аватар.")
        if not isinstance(effect, str) or effect not in EFFECTS:
            raise ValueError("Выберите эффект.")
        required = max(AVATAR_COSTS.get(avatar, 0), EFFECTS[effect][1])
        if totals_for(db, uid)["earned"] < required:
            raise ValueError(f"Нужно токенов для этого комплекта: {required}.")
        db.execute("UPDATE users SET avatar=?,effect=? WHERE id=?", (avatar, effect, uid))
    if "about" in data:
        db.execute("UPDATE users SET about=? WHERE id=?", (about, uid))


def public_user(row):
    user = {k: row[k] for k in ("id", "first", "last", "middle", "birth", "avatar", "effect", "about")}
    birth = dt.date.fromisoformat(row["birth"])
    today = dt.date.today()
    user["age"] = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
    return user


def activity_course(row):
    if row["course"]:
        return row["course"]
    if row["kind"] in ("typing", "python"):
        return row["kind"]
    # Older events only contain the page title or the teacher's description.
    detail = row["detail"].casefold()
    for name in ("scratch", "python", "lego", "solidcraft", "photocraft"):
        if name in detail:
            return name
    if detail.startswith("открыт раздел: старт ·"):
        return "start"
    if "3d-печать" in detail:
        return "printing"
    if row["kind"] == "lesson" and detail.startswith("открыт раздел: ") and detail.endswith(" — кружок робототехники"):
        # Older SolidCraft pages omitted the course name from their titles.
        return "solidcraft"
    return None


SCHOOL_TIME = dt.timezone(dt.timedelta(hours=5))


def calendar_month(db, month):
    today = dt.datetime.now(SCHOOL_TIME).date()
    if month == "current":
        month = today.strftime("%Y-%m")
    first = dt.datetime.strptime(month, "%Y-%m").replace(tzinfo=SCHOOL_TIME)
    if first.strftime("%Y-%m") != month or not 1970 <= first.year <= 9998:
        raise ValueError("Некорректный месяц.")
    end = (first + dt.timedelta(days=31)).replace(day=1)
    students = [dict(row) for row in db.execute(
        "SELECT id,first,last,middle,active FROM users WHERE created < ? ORDER BY last,first",
        (int(end.timestamp()),),
    )]
    events = []
    for row in db.execute("""
        SELECT user_id,kind,course,detail,created FROM activity
        WHERE created >= ? AND created < ? AND (
            kind IN ('lesson','python','typing') OR
            (kind='teacher' AND detail LIKE 'Преподаватель подтвердил:%')
        ) ORDER BY created,id
    """, (int(first.timestamp()), int(end.timestamp()))):
        local = dt.datetime.fromtimestamp(row["created"], SCHOOL_TIME)
        events.append({
            "user": row["user_id"], "day": local.day, "time": local.strftime("%H:%M"),
            "kind": row["kind"], "course": activity_course(row), "detail": row["detail"],
        })
    return {"month": month, "today": today.isoformat(), "students": students, "events": events}


def list_students(db):
    counts = {}
    for uid, item in db.execute("SELECT user_id,item FROM teacher_progress WHERE checked=1"):
        if item in MARKS:
            counts[uid] = counts.get(uid, 0) + 1
    rows = db.execute("""
        SELECT u.id,u.first,u.last,u.middle,u.birth,u.avatar,u.effect,u.about,u.active,u.created,
               a.course,a.kind,a.detail AS detail,a.created AS recent
        FROM users u LEFT JOIN activity a ON a.id=(
            SELECT id FROM activity WHERE user_id=u.id AND (
                kind IN ('lesson','python','typing') OR
                (kind='teacher' AND (course IS NOT NULL OR detail LIKE 'Преподаватель подтвердил:%'
                                     OR detail LIKE 'Преподаватель отменил:%'))
            ) ORDER BY created DESC,id DESC LIMIT 1
        ) ORDER BY u.last,u.first
    """)
    return [
        public_user(row)
        | {
            "active": bool(row["active"]),
            "created": row["created"],
            "completed_count": counts.get(row["id"], 0),
            "total_count": len(MARKS),
            "last_activity": {
                "detail": row["detail"], "created": row["recent"],
                "kind": row["kind"], "course": activity_course(row),
            }
            if row["recent"] is not None
            else None,
        }
        for row in rows
    ]


def admin(handler, db, path, data):
    uid = str(data.get("id", ""))
    if path in ("/api/admin/create", "/api/admin/update"):
        first = str(data.get("first", "")).strip()
        last = str(data.get("last", "")).strip()
        middle = str(data.get("middle", "")).strip()
        birth = str(data.get("birth", ""))
        if not first or not last or any(len(x) > 80 for x in (first, last, middle)):
            raise ValueError("Укажите имя и фамилию (до 80 символов).")
        try:
            date = dt.date.fromisoformat(birth)
        except ValueError:
            raise ValueError("Укажите дату рождения.")
        if date > dt.date.today() or date.year < 1900:
            raise ValueError("Проверьте дату рождения.")
        for existing in db.execute("SELECT id,first,last,middle,birth FROM users"):
            if path == "/api/admin/update" and existing["id"] == uid:
                continue
            if (
                existing["first"].casefold(),
                existing["last"].casefold(),
                existing["middle"].casefold(),
                existing["birth"],
            ) == (first.casefold(), last.casefold(), middle.casefold(), birth):
                raise ValueError("Ученик с такими данными уже существует.")
        if path == "/api/admin/update":
            if not db.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone():
                return handler.reply(404, {"error": "Ученик не найден."})
            db.execute(
                "UPDATE users SET first=?,last=?,middle=?,birth=? WHERE id=?",
                (first, last, middle, birth, uid),
            )
            return handler.reply(200, {"ok": True})
        code = make_code()
        while db.execute(
            "SELECT 1 FROM users WHERE code_hash=?", (digest(normal_code(code)),)
        ).fetchone():
            code = make_code()
        uid = secrets.token_hex(16)
        db.execute(
            "INSERT INTO users(id,first,last,middle,birth,code_hash,code_cipher,created) VALUES(?,?,?,?,?,?,?,?)",
            (
                uid,
                first,
                last,
                middle,
                birth,
                digest(normal_code(code)),
                encrypt_code(uid, code),
                int(time.time()),
            ),
        )
        return handler.reply(201, {"id": uid, "code": code})
    row = db.execute("SELECT id FROM users WHERE id=?", (uid,)).fetchone()
    if not row:
        return handler.reply(404, {"error": "Ученик не найден."})
    if path == "/api/admin/progress-mark":
        credited = mark_progress(db, uid, data)
        return handler.reply(200, {"ok": True, "credited": credited, **totals_for(db, uid)})
    if path == "/api/admin/typing-status":
        result_id = data.get("result_id")
        if type(result_id) is not int:
            raise ValueError("Некорректный результат.")
        updated = db.execute(
            "UPDATE typing_results SET visible=? WHERE id=? AND user_id=?",
            (1 if data.get("visible") is True else 0, result_id, uid),
        )
        if not updated.rowcount:
            return handler.reply(404, {"error": "Результат не найден."})
        return handler.reply(200, {"ok": True})
    if path == "/api/admin/tokens":
        return handler.reply(200, {"ok": True, "balance": grant_extra(db, uid, data)})
    if path == "/api/admin/reveal-code":
        code_cipher = db.execute("SELECT code_cipher FROM users WHERE id=?", (uid,)).fetchone()[
            "code_cipher"
        ]
        if not code_cipher:
            return handler.reply(409, {"error": "Старый код нельзя показать. Выпустите новый код."})
        return handler.reply(200, {"code": decrypt_code(uid, code_cipher)})
    if path == "/api/admin/reset-code":
        code = make_code()
        while db.execute(
            "SELECT 1 FROM users WHERE code_hash=?", (digest(normal_code(code)),)
        ).fetchone():
            code = make_code()
        db.execute(
            "UPDATE users SET code_hash=?,code_cipher=? WHERE id=?",
            (digest(normal_code(code)), encrypt_code(uid, code), uid),
        )
        db.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
        return handler.reply(200, {"code": code})
    if path == "/api/admin/status":
        active = data.get("active") is True
        db.execute("UPDATE users SET active=? WHERE id=?", (int(active), uid))
        if not active:
            db.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
        return handler.reply(200, {"ok": True})
    return handler.reply(404, {"error": "Не найдено."})
