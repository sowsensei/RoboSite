"""Atomic progress updates. Versions belong to individual exercise drafts."""

import json
import time
from copy import deepcopy

from catalog import CATALOG, DRAFT_KEYS, LESSONS, TASKS
from rewards import credits


def completed_keys(payload):
    values = payload.get("completed", [])
    return {x for x in values if isinstance(x, str)} if isinstance(values, list) else set()


def merge_python(previous, payload, expected):
    completed = payload.get("completed", [])
    drafts = payload.get("drafts", {})
    if not isinstance(completed, list) or not all(isinstance(x, str) for x in completed):
        raise ValueError("Некорректный список заданий.")
    if not isinstance(drafts, dict) or not isinstance(expected, dict):
        raise TypeError("Некорректные черновики.")
    saved = previous.copy()
    for field in ("lesson", "exercise"):
        if field in payload and isinstance(payload[field], str) and len(payload[field]) <= 200:
            saved[field] = payload[field]
    old = completed_keys(previous)
    new = TASKS.intersection(completed) - old
    saved["completed"] = sorted(old | new)
    codes = dict(previous.get("drafts") or {})
    versions = dict(previous.get("versions") or {})
    conflicts = {}
    accepted = {}
    for key, code in drafts.items():
        if key not in DRAFT_KEYS or not isinstance(code, str) or len(code) > 15000:
            raise ValueError("Проверьте задание и длину кода (до 15 000 символов).")
        version = versions.get(key, 0)
        if codes.get(key) != code:
            if key in codes and expected.get(key) != version:
                conflicts[key] = {"code": codes[key], "version": version}
                continue
            codes[key] = code
            versions[key] = version + 1
        accepted[key] = versions.get(key, 0)
    saved.update(drafts=codes, versions=versions)
    return saved, new, {"versions": accepted, "conflicts": conflicts}


def save_progress(db, uid, data):
    kind = data.get("kind")
    if kind not in ("python", "typing"):
        raise ValueError("Неизвестный тип прогресса.")
    payload = data.get("payload")
    if not isinstance(payload, dict):
        raise TypeError("Некорректный прогресс.")
    response = {"ok": True}
    now = int(time.time())
    db.execute("BEGIN IMMEDIATE")
    if kind == "python":
        row = db.execute(
            "SELECT payload FROM progress WHERE user_id=? AND kind=?", (uid, kind)
        ).fetchone()
        payload, new, updates = merge_python(
            json.loads(row[0]) if row else {}, payload, data.get("versions", {})
        )
        response.update(updates)
        for lesson in LESSONS:
            count = sum(lesson["id"] + ":" + task in new for task in lesson["exercises"])
            if count:
                detail = f"Python: выполнено заданий — {count}, урок «{lesson['title']}»"
                db.execute(
                    "INSERT INTO activity(user_id,kind,detail,created) VALUES(?,?,?,?)",
                    (uid, kind, detail, now),
                )
    encoded = json.dumps(payload, ensure_ascii=False)
    if kind == "typing" and len(encoded) > 100000:
        raise ValueError("Размер прогресса слишком велик.")
    db.execute(
        "INSERT INTO progress VALUES(?,?,?,?) ON CONFLICT(user_id,kind) DO UPDATE SET payload=excluded.payload,updated=excluded.updated",
        (uid, kind, encoded, now),
    )
    return response


def checked_items(db, uid):
    return {
        r["item"]: bool(r["checked"])
        for r in db.execute("SELECT item,checked FROM teacher_progress WHERE user_id=?", (uid,))
    }


def teacher_items(db, uid):
    checks = checked_items(db, uid)
    row = db.execute("SELECT payload FROM progress WHERE user_id=? AND kind='python'", (uid,)).fetchone()
    completed = completed_keys(json.loads(row[0])) if row else set()
    paid = credits(db, uid)
    lessons = {}
    for lesson in LESSONS:
        key = lesson["id"]
        done = sum(key + ":" + task in completed for task in lesson["exercises"])
        total = len(lesson["exercises"])
        lessons[key] = {
            "id": key,
            "title": lesson["title"],
            "done": done,
            "total": total,
            "completed": done == total,
            "awarded": "python:" + key in paid,
        }
    catalog = deepcopy(CATALOG)
    for section in catalog["sections"]:
        populate_section(section, checks, paid, lessons)
        populate_visits(db, uid, section)
    return catalog


def manual_course(db, uid, course_id):
    section = next((s for s in CATALOG["sections"] if s.get("path") and s["id"] == course_id), None)
    if not section:
        return None
    result = deepcopy(section)
    checks = checked_items(db, uid) if uid else {}
    populate_section(result, checks, credits(db, uid) if uid else {}, {})
    populate_visits(db, uid, result)
    return result


def populate_visits(db, uid, section):
    if not uid or section["id"] != "wordcraft":
        return
    opened = {row[0] for row in db.execute(
        "SELECT DISTINCT detail FROM activity WHERE user_id=? AND kind='lesson' AND course=?",
        (uid, section["id"]),
    )}
    for group in section["groups"]:
        for item in group["items"]:
            item["opened"] = "Открыт урок: " + item["title"] in opened


def populate_section(section, checks, paid, lessons):
    for group in section["groups"]:
        for item in group.get("items", []):
            item["checked"] = checks.get(item["id"], False)
        if "mark_id" in group:
            group["lessons"] = [lessons[key] for key in group["lesson_ids"]]
            group["completed"] = all(lesson["completed"] for lesson in group["lessons"])
            group["checked"] = checks.get(group["mark_id"], False)
        if group.get("reward"):
            reward = group["reward"]
            reward["credited"] = paid.get(reward["id"], 0)
