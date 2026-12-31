"""Build WordCraft. Use --materials with python-docx installed to refresh the starter files."""
import argparse
import json
from html import escape
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "lessons/wordcraft"
ASSETS = OUT / "assets"
DATA = json.loads((ROOT / "server/wordcraft/lessons.json").read_text(encoding="utf-8"))
CATALOG = json.loads((ROOT / "server/progress-catalog.json").read_text(encoding="utf-8"))
COURSE = next(s for s in CATALOG["sections"] if s["id"] == "wordcraft")
ITEMS = [item for group in COURSE["groups"] for item in group["items"]]
TABS = {
    "Файл": [1, 11, 12, 20],
    "Главная": [2, 3, 4, 5, 10, 13],
    "Вставка": [6, 7, 9, 15, 17],
    "Макет": [8, 16],
    "Ссылки": [14, 17],
    "Рецензирование": [18, 19, 20],
}


def material(key, draft, refresh):
    path = ASSETS / (key + ".docx")
    if refresh:
        from docx import Document
        from docx.shared import Mm, Pt
        doc = Document()
        doc.sections[0].page_width = Mm(210)
        doc.sections[0].page_height = Mm(297)
        doc.styles["Normal"].font.name = "Arial"
        doc.styles["Normal"].font.size = Pt(12)
        for line in draft.split("\n"):
            p = doc.add_paragraph(line)
            if key == "toc":
                if line in ("Конструкция", "Испытания"):
                    p.style = "Heading 1"
                elif line in ("Основание", "Датчики"):
                    p.style = "Heading 2"
        doc.save(path)
    with ZipFile(path) as archive:
        root = ElementTree.fromstring(archive.read("word/document.xml"))
        lines = ["".join(p.itertext()) for p in root.findall(".//{*}p")]
        if "\n".join(lines) != draft:
            raise ValueError(f"Refresh {path} using --materials")


def tools():
    blocks = []
    for tab, numbers in TABS.items():
        links = "".join(f'<a href="{ITEMS[n-1]["page"]}#steps">{n:02} · {ITEMS[n-1]["skill"]}</a>'
                        for n in numbers)
        blocks.append(f'<details><summary>{tab}</summary>{links}</details>')
    return "".join(blocks)


def video_block(video):
    folder = video["folder"]
    duration = video["duration"]
    times = [time for time, _ in video["chapters"]]
    if times != sorted(set(times)) or times[0] != 0 or times[-1] >= duration:
        raise ValueError(f"Check chapters for {folder}")
    for filename in (f"{folder}.mp4", f"{folder}.vtt", "poster.jpg"):
        if not (ASSETS / folder / filename).is_file():
            raise FileNotFoundError(filename)
    buttons = "".join(
        f'<button type="button" data-start="{t}"><b>{t//60}:{t%60:02}</b>{escape(label)}</button>'
        for t, label in video["chapters"]
    )
    return f"""<section id="video" class="intro-film wc-film" aria-labelledby="film-title">
<h3 id="film-title">Видеоурок · {duration//60}:{duration%60:02} · без звука</h3>
<video controls playsinline preload="metadata" width="1920" height="1080" poster="assets/{folder}/poster.jpg"
 src="assets/{folder}/{folder}.mp4" aria-labelledby="film-title">
<track kind="captions" label="Русский" srclang="ru" src="assets/{folder}/{folder}.vtt">
</video>
<div class="film-chapters" role="group" aria-label="Главы видео">{buttons}</div>
<p>Подсказки появляются рядом с курсором. Чтобы повторить действие, нажмите на название главы.</p>
</section>
<script type="module" src="/js/solidcraft/film.js?v=3"></script>"""


def video_steps(data):
    paths = dict([
        ("Лист", "M6 3H16L22 9V25H6Z M16 3V10H22 M10 15H18 M10 19H16"),
        ("Курсор", "M9 4H19 M14 4V24 M9 24H19"),
        ("Enter", "M24 6V16H5 M12 9L5 16L12 23"),
        ("Сохранить", "M4 4H20L24 8V24H4Z M9 4V11H19V4 M9 24V16H19V24"),
        ("Открыть", "M3 22V5H12L15 9H24V12 M3 22L7 12H26L22 22Z"),
        ("Выделить", "M6 4L23 15L15 16L12 24Z M17 18L21 24"),
        ("Копировать", "M10 10H24V25H10Z M6 18H4V3H18V6"),
        ("Вставить", "M9 6H5V25H23V6H19 M10 3H18V9H10Z M10 14H18 M10 19H16"),
        ("Отменить", "M11 4L4 11L11 18 M4 11H17A7 7 0 0 1 17 25H13"),
        ("Вырезать", "M10 20A4 4 0 1 1 2 20A4 4 0 1 1 10 20 M26 20A4 4 0 1 1 18 20A4 4 0 1 1 26 20 M9 17L23 3 M19 17L5 3"),
        ("Заменить", "M4 8H23L18 3 M24 20H5L10 25 M4 13V8 M24 15V20"),
    ])
    tools = [(name, paths[name]) for name in data["video"]["tools"]]
    chapters = data["video"]["chapters"]
    if len(tools) != len(data["steps"]) or len(tools) != len(chapters):
        raise ValueError("Check video lesson tools and chapters")
    icons, rows = [], []
    for i, ((label, path), (title, body), (time, _)) in enumerate(zip(tools, data["steps"], chapters), 1):
        icons.append(f'<a href="#step-{i}"><svg viewBox="0 0 28 28" aria-hidden="true">'
                     f'<path d="{path}"/></svg>{label}</a>')
        rows.append(f"""<li id="step-{i}"><span class="step-number">{i}</span>
<div><h4>{escape(title)}</h4><p>{escape(body)}</p>
<a href="#video" data-film-chapter="{i}">▶ Повторить в видео · {time//60}:{time%60:02}</a></div></li>""")
    return f"""<section class="model-card wc-repeat">
<h3>Повторите в WordCraft</h3>
<nav aria-label="Инструменты урока">{"".join(icons)}</nav>
<ol>{"".join(rows)}</ol>
<details><summary>{escape(data["tip"][0])}</summary>
<p>{escape(data["tip"][1])}</p></details>
</section>"""


def lesson(number, item, key, data):
    title = escape(item["title"])
    level = "Основы" if number <= 12 else "Продвинутый уровень"
    draft = escape(data["draft"])
    start = "В первой строке укажите место, во второй — день и время. В конце урока измените время встречи." if number == 1 else (
        "Откройте свой проект из урока 19. Скачайте лист проверки." if number == 20 else
        "Скачайте черновик. Откройте его в WordCraft и сохраните копию со своим именем.")
    start = data.get("start", start)
    files = "" if number == 1 else (
        f'<a class="download-project" href="assets/{key}.docx" download>↓ '
        f'{"Лист проверки" if number == 20 else "Черновик"} · DOCX</a>')
    if key in ("picture", "event", "wrap", "draft"):
        files += '<a class="download-project" href="assets/robot.png" download>↓ Робот · PNG</a>'
    steps = video_steps(data) if data.get("video") else "".join(f'<section class="model-card step" id="step-{i}"><span class="step-number">{i}</span>'
                    f'<div><h3>{escape(label)}</h3><p>{escape(body)}</p></div></section>'
                    for i, (label, body) in enumerate(data["steps"], 1))
    video = video_block(data["video"]) if data.get("video") else ""
    hints = ""
    if video:
        example = f'{key}/example.docx'
        if not (ASSETS / example).is_file():
            raise FileNotFoundError(example)
        hints = (f'<p>{escape(data["comparison"])}</p>'
                 f'<a href="assets/{example}" download>Скачать образец · DOCX</a>')
    options = [(True, data["correct"]), (False, data["wrong"])]
    if number in (2, 3, 5, 8, 10, 11, 14, 16, 17, 20):
        options.reverse()
    answers = "".join(f'<button type="button" data-correct="{str(ok).lower()}" '
                      f'data-feedback="{"Верно. " if ok else "Попробуйте ещё раз. "}{escape(data["why"])}">'
                      f'{escape(text)}</button>' for ok, text in options)
    sample = ""
    if (ASSETS / (key + "-example.pdf")).exists():
        sample = f'<a href="assets/{key}-example.pdf">Посмотреть пример · PDF</a>'
    return f"""<!doctype html>
<!-- Generated by scripts/build_wordcraft.py -->
<html lang="ru"><head>
<meta charset="utf-8"><script src="/js/theme.js"></script>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · WordCraft — Кружок робототехники</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
<link rel="stylesheet" href="/css/style.css?v=30">
<link rel="stylesheet" href="/css/solidcraft-course.css?v=29">
<link rel="stylesheet" href="/css/solidcraft-workshop.css?v=29">
<link rel="stylesheet" href="/css/wordcraft.css">
<link rel="stylesheet" href="/css/theme.css">
</head><body><div id="site-header"></div>
<main class="model-course word-course">
<nav class="crumbs" aria-label="Хлебные крошки"><a href="/lessons/">Все уроки</a> / WordCraft</nav>
<header class="model-header"><div><span class="eyebrow">WordCraft · Открытый курс</span>
<h1>Текстовые документы</h1>
<p>12 уроков основ и 8 продвинутых занятий. Начните с <a href="index.html#lesson">первой записки</a> или перейдите к <a href="styles.html#lesson">работе над докладом</a>.</p></div>
<img src="/assets/img/course-icon-wordcraft.webp" width="116" height="116" alt=""></header>
<div class="model-layout">
<nav class="model-nav" data-course="wordcraft" aria-label="Программа курса"><h2>Маршрут курса</h2>
<p>Загружаем зачёты…</p><a class="resources-link" href="#tools">Поиск по вкладкам ↓</a></nav>
<article class="model-lesson" id="lesson">
<div class="lesson-intro"><span class="lesson-label">Урок {number:02} · WordCraft</span>
<h2>{title}</h2><div class="chips"><span>{level}</span><span>{item["skill"]}</span><span>45 минут</span></div></div>
{video}<nav class="workshop-jumps" aria-label="В этом уроке"><a href="#start">Материалы</a><a href="#steps">Шаги</a><a href="#practice">Практика</a><a href="#review">Проверка</a><a href="#tools">Вкладки</a></nav>
<section id="start" class="model-card word-start">
<div><span class="eyebrow">Задача</span><h3>{escape(data["goal"])}</h3>
<p>{start}</p><div class="word-files">{files}{sample}</div></div>
<div class="word-paper"><small>{"Образец" if number == 1 else "Лист проверки" if number == 20 else "Исходный текст"}</small>{draft}</div></section>
<div id="steps">{steps}</div>
<details class="model-card"><summary>Если что-то пошло не так</summary><p>{escape(data["help"])}</p></details>
<section class="practice-card" id="practice"><span class="eyebrow">Самостоятельная работа</span>
<h3>{escape(data["practice"])}</h3><details><summary>{"Показать подсказки и образец" if hints else "Как проверить результат"}</summary>
{hints or f'<p>Сохраните файл, закройте и откройте его снова. {escape(data["check"])}. Если что-то изменилось, сравните копию с исходным текстом.</p>'}</details></section>
<section class="model-card workshop-question"><h3>{escape(data["question"])}</h3>
<div class="workshop-answers">{answers}</div><p role="status" hidden></p></section>
<section id="review" class="model-card workshop-review" data-message="Проверка завершена. Для зачёта покажите файл преподавателю.">
<h3>Самопроверка</h3><label><input type="checkbox"><span>{escape(data["check"])}</span></label>
<label><input type="checkbox"><span>Самостоятельное задание выполнено</span></label>
<label><input type="checkbox"><span>Я могу найти и открыть сохранённую работу</span></label>
<p role="status">Галочки для самопроверки. За весь раздел после зачёта преподавателем ученик получает 1 токен.</p></section>
<section class="model-card" id="tools"><h3>Уроки по вкладкам</h3>
<div class="word-tabs">{tools()}</div>
<p>В Microsoft Word для Windows ищите команды на одноимённых вкладках. Для работы с изображением или таблицей сначала выделите объект. Названия отдельных кнопок могут отличаться.</p></section>
<nav class="lesson-pager" aria-label="Переход между уроками"></nav>
</article></div></main><div id="site-footer"></div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="/js/main.js"></script>
<script type="module" src="/js/solidcraft-course.js?v=3"></script>
<script type="module" src="/js/solidcraft/workshop.js"></script>
</body></html>
"""


def build():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--materials", action="store_true")
    args = parser.parse_args()
    ASSETS.mkdir(parents=True, exist_ok=True)
    if set(DATA) != {item["id"].split(":")[1] for item in ITEMS}:
        raise ValueError("Check WordCraft catalog")
    for number, item in enumerate(ITEMS, 1):
        key = item["id"].split(":")[1]
        data = DATA[key]
        if number != 1:
            material(key, data["draft"], args.materials)
        page = OUT / item["page"]
        html = lesson(number, item, key, data)
        if args.check:
            if page.read_text(encoding="utf-8") != html:
                raise SystemExit(f"Rebuild {page}")
        else:
            page.write_text(html, encoding="utf-8")


if __name__ == "__main__":
    build()
