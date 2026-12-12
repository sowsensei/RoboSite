"""Read-only course definitions. Each response gets its own copy."""

import json
from pathlib import Path


def load(name):
    return json.loads(Path(__file__).with_name(name).read_text(encoding="utf-8-sig"))


COURSE = load("python-lessons.json")
LESSONS = COURSE["lessons"]
CATALOG = load("progress-catalog.json")
TASKS = {lesson["id"] + ":" + task for lesson in LESSONS for task in lesson["exercises"]}
DRAFT_KEYS = TASKS | {COURSE["sandbox"]["id"] + ":" + task for task in COURSE["sandbox"]["exercises"]}


def index_marks(catalog):
    marks = {}
    sources = set()
    for section in catalog["sections"]:
        if section.get("course"):
            section["groups"] = {"python": COURSE}[section["course"]]["groups"]
        for group in section["groups"]:
            if group.get("lesson_ids"):
                group["mark_id"] = "stage:" + group["id"]
                items = [{"id": group["mark_id"], "title": group["title"]}]
            else:
                items = group["items"]
            for item in items:
                key = item["id"]
                if key in marks:
                    raise ValueError(f"Повтор отметки {key}")
                marks[key] = (section, group, item)
            for reward in [group["reward"]] if group.get("reward") else items:
                amount = reward.get("tokens", 0)
                source = reward["id"]
                if (
                    type(amount) is not int
                    or amount < 0
                    or source in sources
                    or source.startswith("adjust:")
                    or source == "teacher"
                ):
                    raise ValueError(f"Проверьте награду {source}")
                sources.add(source)
    return marks


MARKS = index_marks(CATALOG)
