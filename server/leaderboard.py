from urllib.parse import parse_qs, urlsplit

from rewards import EARNED
from students import AVATARS


def leaderboard(handler, db):
    query = parse_qs(urlsplit(handler.path).query)
    lang = query.get("language", ["ru"])[0]
    try:
        difficulty = int(query.get("difficulty", ["1"])[0])
    except ValueError:
        return handler.reply(400, {"error": "Неверная сложность."})
    if lang not in ("ru", "en") or difficulty not in (1, 2, 3):
        return handler.reply(400, {"error": "Неверный фильтр."})
    token_rows = db.execute(f"""SELECT u.first,u.last,u.avatar,u.effect,{EARNED} AS earned
        FROM users u JOIN token_ledger l ON l.user_id=u.id WHERE u.active=1 GROUP BY u.id
        HAVING earned>0 ORDER BY earned DESC,u.last,u.first LIMIT 10""").fetchall()
    typing_rows = db.execute(
        """SELECT u.first,u.last,u.avatar,u.effect,MAX(r.cpm) AS cpm FROM users u
        JOIN typing_results r ON r.user_id=u.id WHERE u.active=1 AND r.visible=1 AND r.language=? AND r.difficulty=?
        GROUP BY u.id ORDER BY cpm DESC,u.last,u.first LIMIT 10""",
        (lang, difficulty),
    ).fetchall()
    teacher = db.execute(
        "SELECT cpm FROM teacher_typing_bests WHERE language=? AND difficulty=?",
        (lang, difficulty),
    ).fetchone()

    def public_leader(row):
        result = dict(row)
        result["last"] = (result["last"].strip()[:1] + ".") if result["last"].strip() else ""
        if result["avatar"] not in AVATARS:
            result["avatar"] = "robot"
        return result

    return handler.reply(
        200,
        {
            "tokens": [public_leader(row) for row in token_rows],
            "typing": [public_leader(row) for row in typing_rows],
            "teacher_cpm": teacher["cpm"] if teacher else None,
        },
    )
