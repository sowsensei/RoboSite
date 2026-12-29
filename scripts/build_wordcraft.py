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


def illustrations(shots):
    rows = []
    for image, label, action, x, y, width, height in shots:
        path = f"assets/note/{image}.webp"
        if not (OUT / path).is_file():
            raise FileNotFoundError(path)
        rows.append(f"""<div class="wc-action">
<div><h4>{escape(label)}</h4><p>{escape(action)}</p></div>
<a href="{path}" class="wc-locate" aria-label="Где найти — {escape(label)}"
 data-box="{x},{y},{width},{height}">
<span class="wc-detail"><img loading="lazy" src="{path}" alt="{escape(label)} в WordCraft"><i></i></span>
<span class="wc-caption">Где найти <span aria-hidden="true">↗</span></span></a></div>""")
    return "".join(rows)


def first_steps(data):
    links = "".join(f'<a href="#step-{i}">{i}. {label}</a>' for i, label in enumerate(
        ["Новый лист", "Ввод текста", "Меню «Файл»", "Папка", "Имя файла", "Открытие"], 1))
    result = f"""<section class="model-card wc-guide"><h3>Перед началом</h3>
<p>Оставьте урок открытым. Переключайтесь между ним и WordCraft через значки на панели задач Windows.
На снимках показана версия 0.22.0 с тёмной темой. Нажмите «Где найти», чтобы увидеть расположение кнопки и крупный фрагмент.</p>
<nav aria-label="К шагу урока">{links}</nav></section>"""
    for i, step in enumerate(data["steps"], 1):
        extra = ""
        if i == 2:
            extra = """<details><summary>Как исправить ошибку или переключить язык?</summary>
<p>Нажмите Backspace, чтобы стереть символ слева от курсора. Если случайно удалили целую строку, удерживайте Ctrl и нажмите Z.
Если печатаются английские буквы, нажмите на ENG на панели задач Windows и выберите русский язык. Для двоеточия на стандартной русской раскладке нажмите Shift и 6.</p></details>"""
        result += f"""<section class="model-card wc-step" id="step-{i}">
<h3><span class="step-number">{i}</span>{escape(step["title"])}</h3>
<p>{escape(step["body"])}</p>{illustrations(step["shots"])}{extra}</section>"""
    return result


def lesson(number, item, key, data):
    title = escape(item["title"])
    level = "Основы" if number <= 12 else "Продвинутый уровень"
    draft = escape(data["draft"])
    start = "Наберите текст с образца в новом документе." if number == 1 else (
        "Откройте свой проект из урока 19. Скачайте лист проверки." if number == 20 else
        "Скачайте черновик. Откройте его в WordCraft и сохраните копию со своим именем.")
    files = "" if number == 1 else (
        f'<a class="download-project" href="assets/{key}.docx" download>↓ '
        f'{"Лист проверки" if number == 20 else "Черновик"} · DOCX</a>')
    if key in ("picture", "event", "wrap", "draft"):
        files += '<a class="download-project" href="assets/robot.png" download>↓ Робот · PNG</a>'
    steps = first_steps(data) if number == 1 else "".join(f'<section class="model-card step" id="step-{i}"><span class="step-number">{i}</span>'
                    f'<div><h3>{escape(label)}</h3><p>{escape(body)}</p></div></section>'
                    for i, (label, body) in enumerate(data["steps"], 1))
    hints = ""
    viewer = ""
    if number == 1:
        if not (ASSETS / "note/example.docx").is_file():
            raise FileNotFoundError("note/example.docx")
        hints = (illustrations(data["hints"]) +
                 '<a href="assets/note/example.docx" download>Скачать готовую записку для сравнения · DOCX</a>')
        viewer = """<dialog class="wc-view" aria-labelledby="wc-label">
<header><h2 id="wc-label"></h2><form method="dialog"><button autofocus>Закрыть ×</button></form></header>
<div class="wc-scene"><img alt=""><i></i></div>
<div class="wc-focus"><span class="wc-detail"><img alt=""><i></i></span><p></p></div>
</dialog><script src="/js/wordcraft-note.js" defer></script>"""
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
<nav class="workshop-jumps" aria-label="В этом уроке"><a href="#start">Материалы</a><a href="#steps">Шаги</a><a href="#practice">Практика</a><a href="#review">Проверка</a><a href="#tools">Вкладки</a></nav>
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
{viewer}</body></html>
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
