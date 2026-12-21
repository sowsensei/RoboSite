import time

from catalog import MARKS

EARNED = "COALESCE(SUM(CASE WHEN source='teacher' AND amount<0 THEN 0 ELSE amount END),0)"


def totals_for(db, uid):
    total = db.execute(f"SELECT {EARNED} FROM token_ledger WHERE user_id=?", (uid,)).fetchone()[0]
    return {"balance": total, "earned": total}


def credits(db, uid):
    result = {}
    for source, amount in db.execute(
        "SELECT source,SUM(amount) FROM token_ledger WHERE user_id=? GROUP BY source", (uid,)
    ):
        key = source.removeprefix("adjust:")
        result[key] = result.get(key, 0) + amount
    return result


def mark_progress(db, uid, data):
    item_id, checked = data.get("item"), data.get("checked")
    if type(checked) is not bool:
        raise ValueError("Некорректная отметка.")
    if not isinstance(item_id, str) or item_id not in MARKS:
        raise ValueError("Задание не найдено в каталоге.")
    section, group, item = MARKS[item_id]
    if not db.in_transaction:
        db.execute("BEGIN IMMEDIATE")
    previous = db.execute(
        "SELECT checked FROM teacher_progress WHERE user_id=? AND item=?", (uid, item_id)
    ).fetchone()
    db.execute(
        "INSERT INTO teacher_progress VALUES(?,?,?,?) ON CONFLICT(user_id,item) DO UPDATE SET checked=excluded.checked,updated=excluded.updated",
        (uid, item_id, int(checked), int(time.time())),
    )
    changed = (bool(previous["checked"]) if previous else False) != checked
    if changed:
        detail = (
            ("Преподаватель подтвердил: " if checked else "Преподаватель отменил: ")
            + section["title"]
            + " · "
            + item["title"]
        )
        db.execute(
            "INSERT INTO activity(user_id,kind,detail,created,course) VALUES(?,?,?,?,?)",
            (uid, "teacher", detail, int(time.time()), section["id"]),
        )
    reward = group.get("reward") or (
        {"id": item["id"], "tokens": item["tokens"]} if item.get("tokens") else None
    )
    if reward:
        completed = checked
        if group.get("items") and group.get("reward") and checked:
            confirmed = {
                r[0]
                for r in db.execute(
                    "SELECT item FROM teacher_progress WHERE user_id=? AND checked=1", (uid,)
                )
            }
            completed = all(task["id"] in confirmed for task in group["items"])
        source = reward["id"]
        existing = db.execute(
            "SELECT COALESCE(SUM(amount),0) FROM token_ledger WHERE user_id=? AND source IN (?,?)",
            (uid, source, "adjust:" + source),
        ).fetchone()[0]
        # Adding new lessons must not withdraw a previously earned group award.
        if existing and not completed and (checked or not changed):
            return existing
        delta = (reward["tokens"] if completed else 0) - existing
        if delta:
            reason = (
                ("Засчитано: " if delta > 0 else "Отменено: ")
                + section["title"]
                + ": "
                + (group["title"] if group.get("reward") else item["title"])
            )
            db.execute(
                "INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,?,?,?,?)",
                (uid, delta, reason, "adjust:" + source, int(time.time())),
            )
        return existing + delta
    return 0


def grant_extra(db, uid, data):
    amount = data.get("amount")
    reason = str(data.get("reason", "")).strip()
    if type(amount) is not int or not 1 <= amount <= 1000 or not reason or len(reason) > 160:
        raise ValueError("Укажите количество от 1 до 1000 и причину.")
    db.execute("BEGIN IMMEDIATE")
    db.execute(
        "INSERT INTO token_ledger(user_id,amount,reason,source,created) VALUES(?,?,?,?,?)",
        (uid, amount, reason, "teacher", int(time.time())),
    )
    db.execute(
        "INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)",
        (uid, "teacher", "Дополнительные токены: +" + str(amount) + " · " + reason, int(time.time())),
    )
    return totals_for(db, uid)["balance"]
