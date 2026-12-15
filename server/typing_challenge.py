import itertools
import secrets
import time

# Фрагменты составляются случайным образом в текст примерно на 200–300 символов.
CHALLENGE_PARTS = {
    "ru": {
        1: [
            "В мастерской ребята собирают робота и обсуждают, как он будет двигаться по дорожке.",
            "Сначала команда проверяет колёса, затем помогает машине найти дорогу к яркой звезде.",
            "Если робот повернул не туда, ученики спокойно исправляют команду и пробуют ещё раз.",
            "После работы друзья показывают друг другу модели и рассказывают о своих открытиях.",
        ],
        2: [
            "Робот-01 проехал 12 клеток по дорожке и нашёл 3 яркие звезды около синего домика.",
            "Команда-7 собрала 24 детали, а затем проверила 2 мотора и 4 колеса своей модели.",
            "На экране появился счёт = 15, когда маленький робот преодолел 5 сложных препятствий.",
            "За 10 минут ребята построили мост длиной 30 клеток и запустили по нему 2 машины.",
        ],
        3: [
            'Команда "Искра" выполнила задание №7 и получила 95% за точность своего робота!',
            "В файле robot_01.txt записано: 12 + 8 = 20, а цена детали составляет $5.",
            'Ученик спросил: "Готов?" Затем нажал Shift + 2 и ввёл robot@example.com.',
            "Задание №3 выполнено на 100%! Имя проекта: robo_team_42, счёт = 15.",
        ],
    },
    "en": {
        1: [
            "In the workshop the children build a robot and discuss how it will move along a path.",
            "First the team checks its wheels, then helps the machine find a bright and shining star.",
            "If the robot takes a wrong turn, the pupils calmly fix the command and try it once again.",
            "After the lesson the friends share their models and explain what they have discovered.",
        ],
        2: [
            "Robot-01 travels 12 squares along the path and finds 3 stars beside the blue house.",
            "Team-7 collects 24 blocks, checks 2 motors and attaches 4 wheels to its new machine.",
            "The screen shows score = 15 after the little robot passes 5 difficult obstacles.",
            "In 10 minutes the team builds a bridge 30 squares long and sends 2 cars across.",
        ],
        3: [
            'Team "Spark" finished task #7 and achieved 95% accuracy with its small robot!',
            "The file robot_01.txt says 12 + 8 = 20, and the price of one part is $5.",
            'A student asked "Ready?" and typed robot@example.com by pressing Shift + 2.',
            "Task #3 is 100% complete! The project name is robo_team_42 and the score = 15.",
        ],
    },
}


def handle_typing(handler, db, path, data, session):
    teacher = session["role"] == "admin"
    session_hash = session["token_hash"]
    # Admin sessions have no user record. Scope their challenges to the signed-in session.
    participant = f"admin:{session_hash}" if teacher else session["user_id"]
    if path == "/api/typing/start":
        language, difficulty = data.get("language"), data.get("difficulty")
        if language not in CHALLENGE_PARTS or difficulty not in (1, 2, 3):
            raise ValueError("Выберите язык и сложность.")
        db.execute("BEGIN IMMEDIATE")
        parts = CHALLENGE_PARTS[language][difficulty]
        previous = db.execute(
            "SELECT text FROM typing_challenges WHERE user_id=? AND language=? AND difficulty=? ORDER BY started DESC LIMIT 1",
            (participant, language, difficulty),
        ).fetchone()
        candidates = [" ".join(choice) for choice in itertools.permutations(parts, 3)]
        if previous:
            candidates = [text for text in candidates if text != previous["text"]]
        text = secrets.choice(candidates)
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
