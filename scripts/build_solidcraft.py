"""Generate the SolidCraft lessons. Only --export requires SolidCraft CLI."""

import argparse
import hashlib
import json
import math
import re
import zipfile
from xml.etree import ElementTree
import struct
import subprocess
import tempfile
from html import escape
from pathlib import Path
from string import Template
from urllib.parse import urlsplit

import solidcraft_tools

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "server/solidcraft"
OUTPUT = ROOT / "lessons/solidcraft"
ASSETS = OUTPUT / "assets"


def color_parts(path, bodies, palette, offsets, turns):
    """Keep touching parts distinct using named objects from SolidCraft's 3MF."""
    with zipfile.ZipFile(path) as archive:
        root = ElementTree.fromstring(archive.read("3D/3dmodel.model"))
    objects = {o.get("id"): o for o in root.findall(".//{*}object")}
    items = root.findall(".//{*}item")
    if len(items) != len(bodies) or root.get("unit") != "millimeter":
        raise ValueError("Unexpected SolidCraft assembly")
    data = bytearray(84)
    for item in items:
        if item.get("transform"):
            raise ValueError("Expected world-space coordinates")
        obj = objects[item.get("objectid")]
        name = re.sub(r" \(\d+\)$", "", obj.attrib["name"])
        r, g, b = bytes.fromhex(palette[name])
        word = 0x8000 | (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3)
        shift = offsets[name] if offsets else (0, 0, 0)
        vertices = [tuple(float(v.attrib[k]) + d for k, d in zip("xyz", shift))
                    for v in obj.findall(".//{*}vertex")]
        if name in turns:
            angle = math.radians(turns[name])
            co, si = math.cos(angle), math.sin(angle)
            vertices = [(co*x - si*y, si*x + co*y, z) for x, y, z in vertices]
        triangles = obj.findall(".//{*}triangle")
        if not triangles:
            raise ValueError(name)
        for tri in triangles:
            a, b, c = [vertices[int(tri.attrib[k])] for k in ("v1", "v2", "v3")]
            u = [x-y for x, y in zip(b, a)]
            v = [x-y for x, y in zip(c, a)]
            normal = [u[i-2]*v[i-1] - u[i-1]*v[i-2] for i in range(3)]
            length = math.hypot(*normal)
            if length:
                data.extend(struct.pack("<12fH", *(x/length for x in normal), *a, *b, *c, word))
    struct.pack_into("<I", data, 80, (len(data)-84)//50)
    return data


def mesh(name, export, palette, offsets=None, source=None, turns=None):
    if not re.fullmatch(r"[a-z0-9-]+", name):
        raise ValueError(name)
    project = ASSETS / ((source or name) + ".sc")
    dest = ASSETS / (name + ("-spread" if offsets else "") + ".stl")
    stamp = b"RoboSite " + hashlib.sha256(project.read_bytes()).hexdigest().encode()
    if palette:
        stamp = b"RoboRGB " + hashlib.sha256(project.read_bytes() + json.dumps(
            [palette, offsets, turns], sort_keys=True).encode()).hexdigest().encode()
    if export:
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / ("preview.3mf" if palette else "preview.stl")
            result = subprocess.run(
                ["solidcraft-cli", "run", "--in", str(project), "--out", str(path), "--chord", "0.04"],
                check=True,
                stdout=subprocess.PIPE,
            )
            bodies = json.loads(result.stdout)["bodies"]
            if not bodies or any(b["volume_mm3"] <= 0 for b in bodies):
                raise ValueError(project)
            data = color_parts(path, bodies, palette, offsets, turns or {}) if palette else path.read_bytes()
            # Binary STL reserves an 80-byte comment before the triangle count.
            dest.write_bytes(stamp.ljust(80, b" ") + data[80:])
    data = dest.read_bytes()
    if (
        not data.startswith(stamp)
        or len(data) <= 84
        or len(data) != 84 + 50 * struct.unpack_from("<I", data, 80)[0]
    ):
        raise ValueError(f"{dest}: run scripts/build_solidcraft.py --export")


def diagnosis(task):
    if not task:
        return ""
    if len(task["drawings"]) != 2 or task["correct"] not in ("А", "Б"):
        raise ValueError(task["question"])
    options = "".join(
        f'<button type="button" data-correct="{str(label == task["correct"]).lower()}" '
        f'data-feedback="{escape(task["feedback"] if label == task["correct"] else "Посмотри внимательнее и попробуй ещё раз.")}">'
        f'<svg viewBox="0 0 160 108" aria-hidden="true">{drawing}</svg>Схема {label}</button>'
        for label, drawing in zip("АБ", task["drawings"])
    )
    return (
        f'<section class="model-card workshop-question workshop-diagnosis">'
        f'<span class="eyebrow">Найди ошибку · схемы не в масштабе</span>'
        f'<h3>{escape(task["question"])}</h3><div class="workshop-answers">{options}</div>'
        '<p role="status" hidden></p></section>'
    )


def render(template, lesson):
    project = lesson.get("kind") == "project"
    body = {"project": "project.html.in", "video": "video.html.in"}.get(lesson.get("kind"), "exercise.html.in")
    template = Template(template.template.replace("$body", (SOURCE / body).read_text(encoding="utf-8").rstrip()))
    if lesson.get("kind") == "video":
        chapters = "".join(
            f'<button type="button" data-start="{t}"><b>{t//60}:{t%60:02}</b>{escape(name)}</button>'
            for t, name in lesson["chapters"]
        )
        return template.substitute(
            source=lesson["source"], title=escape(lesson["title"]), intro=escape(lesson["intro"]),
            chips="", video=lesson["video"], chapters=chapters,
        )
    if project:
        cards = "".join(
            f'<div><img src="assets/{image}.svg" alt=""><h4>{escape(title)}</h4><p>{escape(prompt)}</p></div>'
            for image, title, prompt in lesson["ideas"]
        )
        return template.substitute(
            source=lesson["source"], title=escape(lesson["title"]), intro=escape(lesson["intro"]),
            chips="", ideas=cards,
            checks="\n".join(f'<label><input type="checkbox" autocomplete="off"><span>{escape(t)}</span></label>'
                             for t in lesson["checks"]),
        )
    return render_exercise(template, lesson)


def exercise_video(video):
    duration = video["duration"]
    times = [t for t, _ in video["chapters"]]
    if not times or times[0] != 0 or times != sorted(set(times)) or times[-1] >= duration:
        raise ValueError(f"Invalid chapters for {video['file']}")
    buttons = "".join(
        f'<button type="button" data-start="{t}"><b>{t//60}:{t%60:02}</b>{escape(name)}</button>'
        for t, name in video["chapters"]
    )
    return f'''
      <section id="video" class="model-card intro-film" aria-labelledby="film-title">
        <h3 id="film-title">Видеоурок · {duration//60}:{duration%60:02} · без звука</h3>
        <video controls playsinline preload="none" width="1920" height="1080" poster="assets/{escape(video["poster"])}" src="assets/{escape(video["file"])}" aria-labelledby="film-title">
        </video>
        <div class="film-chapters" role="group" aria-label="Главы видео">{buttons}</div>
      </section>
      <script type="module" src="/js/solidcraft/film.js?v=3"></script>'''


def render_exercise(template, lesson):
    quiz = lesson["quiz"]
    answers = quiz["answers"]
    if (
        len(answers) < 2
        or sum(a["correct"] for a in answers) != 1
        or not lesson["checks"]
        or not lesson["steps"]
    ):
        raise ValueError(lesson["title"])
    params = {
        k: lesson[k]
        for k in (
            "model",
            "result",
            "reference",
            "application",
            "practice",
            "trouble",
            "resources",
        )
    }
    for key in ("intro", "title", "observe", "note"):
        params[key] = escape(lesson[key])
    video = lesson.get("video")
    params["film"] = exercise_video(video) if video else ""
    params["film_link"] = '<a href="#video">Видеоурок</a>' if video else ""
    params["route"] = solidcraft_tools.route(lesson["route"])
    params["review_message"] = escape(
        lesson.get(
            "review_message", "Всё проверено! Покажи обе работы преподавателю. Только он ставит зачёт."
        )
    )
    params["view_options"] = ""
    if "relief" in lesson:
        params["view_options"] = f'data-relief="{float(lesson["relief"])}" data-elevation="60"'
    params["yaw"] = int(lesson.get("yaw", 32))
    params["diagnosis"] = diagnosis(lesson.get("diagnosis"))
    params["question"] = escape(quiz["question"])
    params["chips"] = "".join(f"<span>{escape(t)}</span>" for t in lesson["chips"])
    params["before"] = (
        f'<section class="model-card">{lesson["before"]}</section>' if lesson["before"] else ""
    )
    params["choices"] = "".join(
        f'<button type="button" data-correct="{str(a["correct"]).lower()}" data-feedback="{escape(a["feedback"])}">{escape(a["text"])}</button>'
        for a in answers
    )
    params["checks"] = "\n".join(
        f'<label><input type="checkbox" autocomplete="off"><span>{escape(t)}</span></label>'
        for t in lesson["checks"]
    )
    params["steps"] = "\n".join(
        f'<section class="model-card step" id="step-{i}"><span class="step-number">{i:02}</span><div><h3>{escape(step["title"])}</h3>{step["html"]}</div></section>'
        for i, step in enumerate(lesson["steps"], 1)
    )
    params["compare"] = params["compare_button"] = ""
    params["main_caption"] = escape(lesson.get("main_caption", "Готовая деталь"))
    if lesson.get("compare"):
        show_alt = escape(lesson.get("compare_label", "До обработки"))
        show_main = escape(lesson.get("main_label", "После обработки"))
        alt_caption = escape(lesson.get("compare_caption", "Исходная деталь"))
        params["compare"] = (
            f'data-compare="assets/{lesson["compare"]}.stl" '
            f'data-show-main="{show_main}" data-show-alt="{show_alt}" '
            f'data-alt-caption="{alt_caption}"'
        )
        params["compare_button"] = (
            f'<button type="button" data-view="compare" aria-pressed="false">{show_alt}</button>'
        )
    if lesson.get("spread"):
        params["compare_button"] += (
            f'<button type="button" data-view="spread" aria-pressed="false" '
            f'data-src="assets/{lesson["model"]}-spread.stl">Раздвинуть детали</button>'
        )
    html = (
        "\n".join(
            line.rstrip() for line in template.substitute(params, source=lesson["source"]).splitlines()
        )
        + "\n"
    )
    for url in re.findall(r'(?:src|href)=["\x27](assets/[^"\x27]+)', html):
        if not (OUTPUT / urlsplit(url).path).is_file():
            raise FileNotFoundError(url)
    return solidcraft_tools.expand_tools(html)


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--export", action="store_true")
    args = parser.parse_args()
    template = Template((SOURCE / "template.html.in").read_text(encoding="utf-8"))
    lessons = {}
    models = {}
    spreads = {}
    rotations = {}
    for path in sorted(SOURCE.glob("*.json")):
        lesson = json.loads(path.read_text(encoding="utf-8"))
        lesson["source"] = path.name
        lessons[OUTPUT / (path.stem + ".html")] = lesson
        if lesson.get("kind") == "video":
            for ext in (".mp4", ".jpg"):
                asset = ASSETS / (lesson["video"] + ext)
                if not asset.stat().st_size:
                    raise ValueError(asset)
            continue
        if lesson.get("kind") == "project":
            for image, _, _ in lesson["ideas"]:
                ElementTree.parse(ASSETS / (image + ".svg"))
            continue
        models[lesson["model"]] = lesson.get("palette")
        if lesson.get("spread"):
            spreads[lesson["model"]] = lesson["spread"]
        if lesson.get("compare"):
            models[lesson["compare"]] = lesson.get("palette")
            # CLI can discard driven joint positions. Rotate the original bodies instead.
            if lesson.get("compare_turn_z"):
                rotations[lesson["compare"]] = (lesson["model"], lesson["compare_turn_z"])
    catalog = json.loads((ROOT / "server/progress-catalog.json").read_text(encoding="utf-8"))
    course = next(s for s in catalog["sections"] if s["id"] == "solidcraft")
    expected = [item["page"] for g in course["groups"] for item in g["items"] if "page" in item]
    expected.extend(g["page"] for g in course["groups"] if "page" in g)
    expected.extend(g["orientation"]["page"] for g in course["groups"] if "orientation" in g)
    if sorted(expected) != sorted(page.name for page in lessons):
        raise ValueError("Check SolidCraft page names in progress-catalog.json and server/solidcraft")
    for model in sorted(models):
        source, turns = rotations.get(model, (None, None))
        mesh(model, args.export, models[model], source=source, turns=turns)
    for model, offsets in spreads.items():
        mesh(model, args.export, models[model], offsets)
    pages = {page: render(template, lesson) for page, lesson in lessons.items()}
    lesson_count = len(pages)
    pages[OUTPUT / "tools/index.html"] = solidcraft_tools.glossary()
    for page, html in pages.items():
        if args.check:
            if page.read_text(encoding="utf-8") != html:
                raise ValueError(f"{page}: run scripts/build_solidcraft.py")
        else:
            page.parent.mkdir(parents=True, exist_ok=True)
            page.write_bytes(html.encode())
    print(f"SolidCraft: {lesson_count} lessons, {len(models) + len(spreads)} previews, {len(solidcraft_tools.TOOLS)} tools")


if __name__ == "__main__":
    main()
