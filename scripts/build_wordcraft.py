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
    "Главная": [2, 3, 4, 5, 6, 13],
    "Вставка": [7, 8, 10, 15, 17],
    "Макет": [9],
    "Формат рисунка": [16],
    "Ссылки": [14, 17],
    "Рецензирование": [18, 19, 20],
}


def event_starter(doc, draft):
    from docx.shared import Cm, Pt, RGBColor
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    section = doc.sections[0]
    section.left_margin = section.right_margin = Cm(2)
    section.top_margin = section.bottom_margin = Cm(1.6)
    lines = draft.splitlines()

    def caption(text, size, color, before=0):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(before)
        run = p.add_run(text)
        run.bold = True
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor.from_string(color)

    caption(lines[0], 13, "266CBD")
    doc.add_paragraph(lines[1])
    doc.add_paragraph(lines[2])
    caption(lines[3], 18, "19385F", 6)
    table = doc.add_table(rows=0, cols=2)
    table.autofit = False
    table.columns[0].width, table.columns[1].width = Cm(4.5), Cm(12.5)
    for i, line in enumerate(lines[4:-1]):
        cells = table.add_row().cells
        for j, text in enumerate(line.split(" ", 1)):
            fill = OxmlElement("w:shd")
            fill.set(qn("w:fill"), (("19385F", "265590")[i % 2] if not j else ("E5F0FF", "F2F7FE")[i % 2]))
            cells[j]._tc.get_or_add_tcPr().append(fill)
            p = cells[j].paragraphs[0]
            p.paragraph_format.space_before = p.paragraph_format.space_after = Pt(8)
            if not j:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            else:
                p.paragraph_format.left_indent = Cm(0.5)
            run = p.add_run(text)
            run.bold = not j
            run.font.size = Pt(16)
            run.font.color.rgb = RGBColor.from_string("19385F" if j else "FFFFFF")
    caption(lines[-1], 14, "19385F", 16)


def project_starter(doc, draft):
    from docx.shared import Mm, Pt, RGBColor
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK

    doc.styles["Normal"].font.size = Pt(13)
    for line in draft.splitlines():
        if line.startswith(("Вправо ", "Влево ", "Вверх ", "Вниз ")):
            if line.startswith("Вправо "):
                table = doc.add_table(rows=0, cols=2)
                table.style = "Light Shading Accent 1"
                table.columns[0].width, table.columns[1].width = Mm(38), Mm(108)
            for cell, text in zip(table.add_row().cells, line.split(" ", 1)):
                cell.text = text
                fmt = cell.paragraphs[0].paragraph_format
                fmt.space_before = fmt.space_after = Pt(6)
            continue
        if line in ("Подготовка поля", "Проверка маршрута"):
            doc.paragraphs[-1].add_run().add_break(WD_BREAK.PAGE)
        p = doc.add_paragraph(line)
        if line == "Маршрут для робота":
            p.style = "Title"
        elif line == "Подготовка поля":
            p.style = "Heading 1"
        elif line.startswith("Рис. 1."):
            picture = doc.paragraphs[-2]
            picture.add_run().add_picture(str(ASSETS / "robot.png"), width=Mm(65))
            picture.alignment = p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.runs[0].italic = True
        elif line in ("Пробный маршрут", "Задание для пары", "Источники"):
            p.runs[0].bold = True
            p.runs[0].font.color.rgb = RGBColor.from_string("24528A")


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
        if key == "event":
            event_starter(doc, draft)
        elif key == "draft":
            project_starter(doc, draft)
        else:
            for index, line in enumerate(draft.split("\n")):
                p = doc.add_paragraph()
                if key == "wrap":
                    if index == 0:
                        p.style = "Title"
                    elif index == 1:
                        p.add_run().add_picture(str(ASSETS / "robot.png"), width=Mm(50))
                p.add_run(line)
                if key == "final":
                    if index == 0:
                        p.style = "Title"
                    else:
                        p.paragraph_format.space_before = Pt(14)
                        p.runs[0].font.size = Pt(14)
                elif key == "sources":
                    if index == 0:
                        p.style = "Title"
                    elif line == "Источники":
                        p.style = "Heading 1"
                elif key == "numbers":
                    if line == "Наблюдения за моделью":
                        p.style = "Title"
                    elif line.startswith("День "):
                        p.style = "Heading 1"
                elif key == "toc":
                    if line in ("Конструкция", "Испытания"):
                        p.style = "Heading 1"
                    elif line in ("Основание", "Датчики"):
                        p.style = "Heading 2"
        doc.save(path)
    with ZipFile(path) as archive:
        root = ElementTree.fromstring(archive.read("word/document.xml"))
        lines = []
        for block in root.find("./{*}body"):
            if block.tag.endswith("}p"):
                lines.append("".join(block.itertext()))
            elif block.tag.endswith("}tbl"):
                for row in block.findall("./{*}tr"):
                    lines.append(" ".join("".join(cell.itertext()) for cell in row.findall("./{*}tc")))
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
        ("Таблица", "M3 4H25V24H3ZM3 11H25M3 18H25M10 4V24M18 4V24"),
        ("Tab", "M3 14H20M14 8L20 14L14 20M24 6V22"),
        ("Ячейки", "M3 4H25V24H3ZM3 14H25M14 4V24M6 7H11V11H6Z"),
        ("Новая строка", "M3 3H25V14H3ZM3 9H25M14 3V14M10 21H18M14 17V25"),
        ("Ширина", "M3 5V23M25 5V23M6 14H22M10 10L6 14L10 18M18 10L22 14L18 18"),
        ("Дизайн таблицы", "M3 4H25V24H3ZM3 7H25M3 10H25M3 17H25M12 10V24"),
        ("Размер бумаги", "M4 3H20V24H4Z M8 8H16M8 12H16 M24 4V23M22 6L24 4L26 6M22 21L24 23L26 21"),
        ("Ориентация", "M4 18V3H15V8 M9 12H25V25H9Z M19 4Q24 4 24 9L21 7M24 9L26 6"),
        ("Поля", "M4 3H24V25H4Z M8 7H20V21H8Z"),
        ("Переносы", "M3 6H24 M3 12H20A5 5 0 0 1 20 22H14 M17 19L14 22L17 25 M3 19H9"),
        ("Разрыв страницы", "M5 10V3H23V10 M5 18V25H23V18 M2 14H5 M9 14H12 M16 14H19 M23 14H26"),
        ("Ctrl + Enter", "M2 5H26V23H2Z M6 9H8 M12 9H14 M18 9H20 M21 13V18H9 M12 15L9 18L12 21"),
        ("Ctrl + Home", "M4 4H24 M14 24V9 M7 16L14 9L21 16"),
        ("Сохранить как", "M11 24H4V4H20L24 8V12 M9 4V11H19V4 M14 21L22 13L25 16L17 24L13 25Z"),
        ("DOCX", "M5 3H17L23 9V25H5Z M17 3V9H23 M9 14H19 M9 18H19 M9 22H15"),
        ("Экспорт PDF", "M15 3H5V25H23V15 M12 16L24 4 M16 4H24V12"),
        ("Вложение", "M23 13L13 23A7 7 0 0 1 3 13L13 3A5 5 0 0 1 20 10L10 20A3 3 0 0 1 6 16L16 6"),
        ("Печать", "M7 10V3H21V10 M7 20H3V10H25V20H21 M7 16H21V25H7Z M20 13H21"),
        ("Квадрат", "M3 4H25M3 9H11M3 14H11M3 19H11M3 24H25M15 9H25V19H15Z"),
        ("Перемещение", "M14 2V26M2 14H26M10 6L14 2L18 6M10 22L14 26L18 22M6 10L2 14L6 18M22 10L26 14L22 18"),
        ("Сверху и снизу", "M3 3H25M3 25H25M7 8H21V20H7Z"),
        ("Рисунки", "M3 4H25V24H3Z M3 20L10 13L16 19L20 15L25 20 M20 9A2 2 0 1 1 16 9A2 2 0 1 1 20 9"),
        ("Угловой маркер", "M4 20V4H20 M11 11L21 21 M11 17V11H17 M19 19H25V25H19Z"),
        ("Подпись", "M4 3H24V17H4Z M7 23H21"),
        ("Найти", "M19 11A8 8 0 1 1 3 11A8 8 0 1 1 19 11M17 17L25 25"),
        ("Совпадения", "M3 5H7V9H3ZM12 7H25M3 13H7V17H3ZM12 15H25M3 21H7V25H3ZM12 23H25"),
        ("Заменить все", "M3 6H24L20 2M3 14H24L20 10M3 22H24L20 18"),
        ("Пробелы", "M3 12V19H25V12M8 9H9M19 9H20"),
        ("Заменить", "M4 8H23L18 3 M24 20H5L10 25 M4 13V8 M24 15V20"),
        ("Стили", "M3 4H25V24H3ZM7 18L11 9L15 18M9 15H13M18 10H22M18 15H22"),
        ("Заголовок", "M6 9V4H22V9M14 4V19M10 19H18M3 24H25"),
        ("Заголовок 1", "M4 5V23M14 5V23M4 14H14M19 11L23 8V21M19 21H26"),
        ("Заголовок 2", "M3 5V23M13 5V23M3 14H13M18 11C19 5 28 8 25 13L18 21H26"),
        ("Номер страницы", "M5 2H18L23 7V26H5ZM18 2V7H23M12 17L15 15V23M12 23H18"),
        ("Верхний колонтитул", "M4 3H24V25H4ZM4 10H24M8 6.5H20M8 15H20M8 19H17"),
        ("Колонтитулы", "M4 3H24V25H4ZM4 10H24M4 18H24M8 6.5H20M12 21.5H16"),
        ("Гиперссылка", "M11 17L17 11M9 12L5 16A5 5 0 0 0 12 23L16 19M12 9L16 5A5 5 0 0 1 23 12L19 16"),
        ("Сноска", "M3 16L8 4L13 16M5 12H11M18 6L21 3V11M18 11H24M3 20H15M3 24H24"),
        ("Источники", "M14 7Q9 3 2 5V22Q9 20 14 24Q19 20 26 22V5Q19 3 14 7V24M6 10H10M18 10H22M6 15H10M18 15H22"),
        ("Комментарий", "M3 4H25V19H13L7 25V19H3ZM8 9H20M8 14H16"),
        ("Отслеживание", "M5 25V3H20L24 7V11M9 8H16M9 13H14M11 24L13 19L22 10L26 14L17 23Z"),
        ("Замена", "M3 8H24L19 3M24 8L19 13M25 20H4L9 15M4 20L9 25"),
        ("Отклонить", "M4 3H19L23 7V11M4 3V25H11M14 14L25 25M25 14L14 25"),
        ("Принять", "M4 3H19L23 7V11M4 3V25H11M12 19L17 24L26 13"),
        ("Оглавление", "M3 5H15M8 11H17M8 17H17M3 23H15M19 5H20M19 23H20M24 5H25M24 11H25M24 17H25M24 23H25"),
        ("Обновить таблицу", "M24 11A10 10 0 0 0 5 9M5 3V9H11M4 17A10 10 0 0 0 23 19M23 25V19H17"),
        ("Навигация", "M3 4H25V24H3ZM14 4V24M6 9H11M8 13H11M6 18H11M17 9H22M17 13H22"),
        ("Шрифт", "M2 23L10 4L18 23M5 16H15M1 23H6M15 23H20M24 13V23M24 18A4 5 0 1 0 24 19"),
        ("Размер", "M3 22L10 5L17 22M6 16H14M23 4V24M20 7L23 4L26 7M20 21L23 24L26 21"),
        ("Полужирный", "M7 4H15C23 4 23 14 15 14H7M7 14H16C25 14 25 24 16 24H7ZM7 4V24M10 4V24"),
        ("Цвет букв", "M6 19L14 3L22 19M9 14H19M4 24H24M4 25H24"),
        ("Абзац", "M24 4H11A6 6 0 0 0 11 16H14M14 4V24M20 4V24"),
        ("По центру", "M3 5H25M8 11H20M3 17H25M8 23H20"),
        ("Справа", "M3 5H25M12 11H25M3 17H25M12 23H25"),
        ("Отступ слева", "M3 5H25M13 11H25M13 17H25M3 23H25M2 14H9M6 11L9 14L6 17"),
        ("Интервал", "M3 4H25M3 24H25M14 8V20M10 12L14 8L18 12M10 16L14 20L18 16"),
        ("Два списка", "M3 4H12V24H3ZM16 4H25V24H16ZM6 10H9M6 15H9M19 10H22M19 15H22"),
        ("Маркеры", "M4 5H5M4 14H5M4 23H5M10 5H25M10 14H25M10 23H25"),
        ("Нумерация", "M3 4L5 3V8M3 12Q8 9 7 13L3 17H7M3 20H7L5 22Q9 25 3 25M11 5H25M11 14H25M11 23H25"),
        ("Новый пункт", "M4 5H24M4 23H24M4 14H10M7 11V17M15 14H24"),
        ("Выход из списка", "M4 4H6M11 4H25M4 11H6M11 11H25M23 16V21H4M9 16L4 21L9 26"),
        ("Проверка", "M4 14L11 21L24 6"),
        ("Курсив и подчёркивание", "M5 5H12M3 21H10M10 5L5 21M15 6V16A5 5 0 0 0 25 16V6M15 25H25"),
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
    draft = escape(data.get("outline", data["draft"]))
    start = "В первой строке укажите место, во второй — день и время. В конце урока измените время встречи." if number == 1 else (
        "Откройте свой проект из урока 19. Скачайте лист проверки." if number == 20 else
        "Скачайте черновик. Откройте его в WordCraft и сохраните копию со своим именем.")
    start = data.get("start", start)
    if data.get("address"):
        address = escape(data["address"])
        start += f' <code style="overflow-wrap:anywhere;user-select:all">{address}</code>'
    draft_download = 'download="Черновик.docx"' if key == "pdf" else "download"
    if key == "draft":
        draft_download = 'download="Маршрут-v1.docx"'
    files = "" if number == 1 else (
        f'<a class="download-project" href="assets/{key}.docx" {draft_download}>↓ '
        f'{"Лист проверки" if number == 20 else "Черновик"} · DOCX</a>')
    if key == "final":
        files = ('<a class="download-project" href="assets/draft/example.docx" download="Маршрут-v1.docx">↓ Маршрут-v1.docx</a>' + files)
    if key == "review":
        marked = ASSETS / "review/marked.docx"
        if not marked.is_file():
            raise FileNotFoundError(marked)
        files += '<a class="download-project" href="assets/review/marked.docx" download="Встреча с правками.docx">↓ С правками · DOCX</a>'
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
        if key == "draft":
            hints = (f'<p>{escape(data["comparison"])}</p>'
                     f'<a href="assets/{example}" download="Маршрут-образец-v1.docx">Скачать образец · DOCX</a>')
        if key == "final":
            hints = (f'<p>{escape(data["comparison"])}</p><div class="word-files">'
                     f'<a href="assets/{example}" download="Маршрут-v2.docx">↓ Маршрут-v2.docx</a>'
                     '<a href="assets/final-example.pdf" download="Маршрут-v2.pdf">↓ Маршрут-v2.pdf</a></div>')
        if key == "pdf":
            hints = (f'<p>{escape(data["comparison"])}</p><div class="word-files">'
                     f'<a href="assets/{example}" download="Встреча-16.docx">↓ Встреча-16.docx</a>'
                     '<a href="assets/pdf-example.pdf" download="Встреча-16.pdf">↓ Встреча-16.pdf</a></div>')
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
<div class="word-paper"><small>{"Образец" if number == 1 else "Лист проверки" if number == 20 else "План проекта" if "outline" in data else "Исходный текст"}</small>{draft}</div></section>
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
