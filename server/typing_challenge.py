import json
import secrets
import time

from typing_texts import STORIES


def next_text(db, participant, language, difficulty):
    # Keep the rotation across logins, separate from short-lived attempts.
    key = (participant, language, difficulty)
    row = db.execute(
        "SELECT seen FROM typing_rotation WHERE participant=? AND language=? AND difficulty=?", key
    ).fetchone()
    seen = json.loads(row["seen"]) if row else []
    stories = STORIES[language]
    available = [i for i in range(len(stories)) if i not in seen]
    if not available:
        # Start a new round away from the stories used most recently.
        available = [i for i in range(len(stories)) if i not in seen[-3:]]
        seen = []
    index = secrets.choice(available)
    db.execute(
        "INSERT OR REPLACE INTO typing_rotation(participant,language,difficulty,seen) VALUES(?,?,?,?)",
        (*key, json.dumps([*seen, index])),
    )
    story = stories[index]
    return story[0] + " " + story[difficulty]


def handle_typing(handler, db, path, data, session):
    teacher = session["role"] == "admin"
    session_hash = session["token_hash"]
    # Admin sessions have no user record. Scope their challenges to the signed-in session.
    participant = f"admin:{session_hash}" if teacher else session["user_id"]
    if path == "/api/typing/start":
        language, difficulty = data.get("language"), data.get("difficulty")
        if language not in STORIES or type(difficulty) is not int or difficulty not in (1, 2, 3):
            raise ValueError("Выберите язык и сложность.")
        db.execute("BEGIN IMMEDIATE")
        text = next_text(db, "teacher" if teacher else participant, language, difficulty)
        challenge_id = secrets.token_urlsafe(24)
        db.execute(
            "DELETE FROM typing_challenges WHERE user_id=? OR started<?",
            (participant, time.time() - 1800),
        )
        db.execute(
            "INSERT INTO typing_challenges(id,user_id,session_hash,language,difficulty,text,started) VALUES(?,?,?,?,?,?,?)",
            (
                challenge_id,
                participant,
                session_hash,
                language,
                difficulty,
                text,
                time.time(),
            ),
        )
        return handler.reply(200, {"id": challenge_id, "text": text})
    if path == "/api/typing/finish":
        db.execute("BEGIN IMMEDIATE")
        challenge = db.execute(
            "SELECT * FROM typing_challenges WHERE id=? AND user_id=? AND session_hash=? AND used=0",
            (str(data.get("id", "")), participant, session_hash),
        ).fetchone()
        if not challenge:
            return handler.reply(409, {"error": "Зачёт не найден или уже завершён. Начните заново."})
        elapsed = time.time() - challenge["started"]
        if elapsed < 5 or elapsed > 1800:
            return handler.reply(400, {"error": "Время зачёта недопустимо. Начните заново."})
        if data.get("text") != challenge["text"]:
            raise ValueError("Исправьте ошибки, чтобы завершить зачёт.")
        accuracy = data.get("accuracy")
        if accuracy is not None and (type(accuracy) is not int or not 0 <= accuracy <= 100):
            raise ValueError("Некорректная точность.")
        cpm = round(len(challenge["text"]) * 60 / elapsed)
        db.execute("UPDATE typing_challenges SET used=1 WHERE id=?", (challenge["id"],))
        if teacher:
            db.execute(
                """INSERT INTO teacher_typing_bests(language,difficulty,cpm) VALUES(?,?,?)
                   ON CONFLICT(language,difficulty) DO UPDATE SET cpm=MAX(cpm,excluded.cpm)""",
                (challenge["language"], challenge["difficulty"], cpm),
            )
        else:
            db.execute(
                "INSERT INTO typing_results(user_id,language,difficulty,chars,elapsed,cpm,created,accuracy) VALUES(?,?,?,?,?,?,?,?)",
                (
                    participant,
                    challenge["language"],
                    challenge["difficulty"],
                    len(challenge["text"]),
                    elapsed,
                    cpm,
                    int(time.time()),
                    accuracy,
                ),
            )
            db.execute(
                "INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)",
                (
                    participant,
                    "typing",
                    f"Зачёт: {cpm} зн/мин, {challenge['language']}, сложность {challenge['difficulty']}",
                    int(time.time()),
                ),
            )
        return handler.reply(
            200, {"cpm": cpm, "elapsed": round(elapsed, 1), "chars": len(challenge["text"])}
        )
