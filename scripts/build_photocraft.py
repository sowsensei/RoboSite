"""Build the PhotoCraft lessons and illustrated reference from server/photocraft."""
import argparse
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "server" / "photocraft"
SITE = ROOT / "lessons" / "photocraft"


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


TOOLS = read(SOURCE / "tools.json")
CATALOG = read(SOURCE.parent / "progress-catalog.json")
COURSE = next(c for c in CATALOG["sections"] if c["id"] == "photocraft")
INTRO = COURSE["groups"][0]["orientation"]
ITEMS = [item for group in COURSE["groups"] for item in group["items"]]


def asset(name):
    if not (SITE / "assets" / name).is_file():
        raise FileNotFoundError(name)
    return "assets/" + name


def locator(key, compact=False):
    data = TOOLS[key]
    label = escape(data["label"])
    icon = f'<img src="assets/tools/{key}.svg" width="36" height="36" alt="">'
    coords = ",".join(map(str, data["spot"]))
    return (f'<button type="button" class="locate" data-point="{coords}" data-tool="{key}" '
            f'data-label="{label}" data-location="{escape(data["location"])}" '
            f'aria-label="Где найти инструмент «{label}»" aria-haspopup="dialog">{icon}'
            f'{" " if compact else "<span>Где найти</span>"}</button>')


def tool(key, expanded=False):
    data = TOOLS[key]
    text = f'<strong>{escape(data["label"])}</strong><small>{escape(data["location"])}</small>'
    hint = f'<p>{escape(data["description"])}</p>'
    if expanded:
        return f'<section class="tool-entry" id="{key}">{locator(key)}<div>{text}{hint}</div></section>'
    return (f'<div class="tool-entry">{locator(key)}<details>'
            f'<summary><span>{text}</span></summary>{hint}</details></div>')


def figure(text):
    name, caption = text[1:].split("|")
    return (f'<figure><img loading="lazy" src="{asset(name)}" alt="{escape(caption)}">'
            f'<figcaption>{escape(caption)}</figcaption></figure>')


def gradient_demo(key):
    if key == "blend":
        stage = (f'<div class="gradient-stage"><img src="{asset("island.png")}" alt="Дневное озеро">'
                 f'<img src="{asset("night.png")}" alt="Ночная версия на маске"></div>')
        task = "Оставь солнце на дневной стороне, а дом перенеси в ночь. Нижняя полоска показывает саму маску."
        controls = '<label>Центр перехода <input name="middle" type="range" min="0" max="100" value="50"></label>'
    elif key == "gradient":
        stage = '<div class="gradient-stage"></div>'
        task = "Сравни линейный и радиальный переходы. Сделай закат из своих цветов, а затем повтори его в редакторе."
        controls = """
          <label>Начало <input type="color" name="start" value="#292380"></label>
          <label>Конец <input type="color" name="end" value="#ff8971"></label>
          <label><input name="radial" type="checkbox"> Радиальный</label>"""
    else:
        return ""
    return f"""
    <section class="model-card gradient-lab" hidden>
      <h3>Попробуй на сайте</h3><p>{task}</p>
      {stage}
      <div class="gradient-controls">{controls}
        <label>Длина перехода <input name="length" type="range" min="1" max="100" value="60"></label>
        <label><input type="checkbox" name="reverse"> Наоборот</label>
      </div>
    </section>"""


def layer_demo():
    names = ["Имя робота", "Глаза", "Робот", "Искры", "Синяя подложка", "Фон"]
    rows = "".join(
        f'<label data-layer="{i}"><input type="checkbox" checked>{name}</label>'
        for i, name in enumerate(names)
    )
    stacks = ""
    for version in (0, 1):
        pieces = "".join(
            f'<img data-layer="{i}" src="{asset(f"demo-{i}-{version}.png")}" loading="lazy" alt="">'
            for i in reversed(range(len(names)))
        )
        stacks += f'<div class="stack">{pieces}</div>'
    return f"""
    <div class="layer-demo" hidden>
      <h4>Попробуй на сайте</h4>
      <p>Выключи глаза и снова включи их. Теперь опусти глаза под корпус. Что изменилось в списке?</p>
      <div class="lab-layout">
        <div class="lab-canvas" aria-hidden="true">{stacks}</div>
        <div class="lab-controls">
          <label><input id="color-toggle" type="checkbox">Смена цвета</label>
          <label class="lab-opacity">Непрозрачность <output>100%</output>
            <input id="strength" type="range" min="0" max="100" value="100" disabled>
          </label>
          {rows}
        </div>
      </div>
      <div class="versions"><button type="button" id="reorder">Опустить глаза под корпус</button>
      <button type="button" id="reset-demo">Сбросить</button></div>
      <p role="status"></p><small>Это тренажёр. Повтори действия в PhotoCraft, чтобы сохранить свою работу.</small>
    </div>"""


def step(n, data, count, demo=False):
    lines = data["lines"]
    instructions = "".join(f"<li>{escape(s)}</li>" for s in lines if not s.startswith("@"))
    figures = "".join(figure(s) for s in lines if s.startswith("@"))
    next_id = f"step-{n+1}" if n < count else "practice"
    return f"""
    <section class="model-card step" id="step-{n}">
      <span class="step-number">{n:02}</span><div>
      <h3>{escape(data['title'])}</h3>
      {tool(data['tool'])}
      <ol>{instructions}</ol>{figures}
{layer_demo() if demo else ''}
      <a class="step-next" href="#{next_id}">Дальше ↓</a>
      </div>
    </section>"""


def lesson_video(video, poster, title):
    def timestamp(seconds):
        return f"{seconds // 60}:{seconds % 60:02}"

    src = asset(video["file"])
    duration = video["duration"]
    starts = [time for time, _ in video["chapters"]]
    if not starts or starts[0] != 0 or starts != sorted(set(starts)) or starts[-1] >= duration:
        raise ValueError(f"Invalid chapters for {src}")
    chapters = "".join(
        f'<button type="button" data-time="{time}"><span>{timestamp(time)}</span> {escape(label)}</button>'
        for time, label in video["chapters"]
    )
    return f"""
      <section id="video" class="model-card lesson-video" aria-labelledby="video-title">
        <h3 id="video-title">Видеоурок · {timestamp(duration)} · без звука</h3>
        <video controls playsinline preload="none" poster="{asset(poster)}" src="{src}" aria-label="{title}">
          <track kind="metadata" srclang="ru" label="Подсказки" src="{asset(video['instructions'])}">
        </video>
        <details class="video-help">
          <summary>Прочитать подсказку к текущему действию</summary>
          <p class="video-instruction">Выбери шаг или запусти видео. Подсказки появятся рядом с указателем.</p>
        </details>
        <div class="video-chapters" role="group" aria-label="Перейти к шагу в видео" hidden>{chapters}</div>
        <a href="{src}" download>Скачать видео в MP4</a>
      </section>"""


def orientation():
    data = read(SOURCE / "interface.json")
    title = escape(INTRO["title"])
    guide = "".join(
        f'<dt>{escape(label)}</dt><dd>{escape(description)}</dd>'
        for label, description in data["guide"]
    )
    return f"""
  <div class="model-layout">
    <nav class="model-nav" data-course="photocraft" aria-label="Программа курса">
      <h2>Маршрут курса</h2><p>Загружаем уроки…</p>
      <a class="resources-link" href="tools.html?from=interface">Справочник инструментов ↗</a>
    </nav>
    <article class="model-lesson" id="lesson" data-task="interface">
      <div class="lesson-intro">
        <span class="lesson-label">Урок 00 · PhotoCraft</span>
        <h2>{title}</h2><p>{escape(data["goal"])}</p>
        <p>Открой PhotoCraft и повторяй действия из видео. Сохранять работу и получать зачёт пока не нужно.</p>
        <nav class="workshop-jumps" aria-label="В этом уроке">
          <a href="{asset('robby.pcraft')}" download>Скачать robby.pcraft ↓</a>
          <a href="#video">Видеоурок</a><a href="#guide">Памятка</a>
        </nav>
      </div>
      {lesson_video(data["video"], "interface-cover.jpg", title)}
      <section id="guide" class="model-card">
        <h3>Где что находится</h3><dl>{guide}</dl>
        <details><summary>Проверь себя. Как вернуть панель «Слои»?</summary>
          <p>Открой «Окно». Если возле пункта «Слои» нет галочки, нажми на него. Если галочка есть, закрой меню клавишей Esc и найди вкладку «Слои» справа.</p>
        </details>
      </section>
      <nav class="lesson-pager" aria-label="Переход между уроками"></nav>
    </article>
  </div>"""


def lesson(item, number):
    key = item["id"].split(":")[1]
    data = read(SOURCE / (key + ".json"))
    views = data["views"]
    final = list(views)[-1]
    versions = "".join(
        f'<button type="button" aria-pressed="{str(name == final).lower()}" data-src="{asset(name)}">{escape(label)}</button>'
        for name, label in views.items()
    )
    files = "".join(
        f'<a download href="{asset(name)}">{escape(label)}<small>↓ {name}</small></a>'
        for name, label in data["files"].items()
    )
    count = len(data["steps"])
    steps = "".join(step(n, s, count, key == "layers" and s["tool"] == "layers")
                    for n, s in enumerate(data["steps"], 1))
    route = "".join(
        f'<span>{locator(s["tool"], True)}<a href="#step-{n}">'
        f'{n}. {escape(TOOLS[s["tool"]]["label"])}</a></span>'
        for n, s in enumerate(data["steps"], 1)
    )
    checks = "".join(f'<label><input type="checkbox"><span>{escape(check)}</span></label>' for check in data["review"])
    question, *answers = data["quiz"]
    assert sum(len(a) == 3 and a[2] is True for a in answers) == 1
    choices = "".join(
        f'<button type="button" data-feedback="{escape(a[1])}" data-correct="{str(len(a) == 3 and a[2]).lower()}">{escape(a[0])}</button>'
        for a in answers
    )
    title = escape(item["title"])
    video = lesson_video(data["video"], final, title) if data.get("video") else ""
    video_link = '<a href="#video">Видеоурок</a>' if video else ""
    text, hint = map(escape, data["practice"])
    first = escape(next(iter(data["files"])))
    start = f"Сначала скачай и открой в PhotoCraft <strong>{first}</strong>."
    return f"""
  <div class="model-layout">
    <nav class="model-nav" data-course="photocraft" aria-label="Программа курса">
      <h2>Маршрут курса</h2><p>Загружаем уроки…</p>
      <a class="resources-link" href="tools.html?from={key}">Справочник инструментов ↗</a>
    </nav>
    <article class="model-lesson" id="lesson" data-task="{key}">
      <div class="lesson-intro"><span class="lesson-label">Урок {number:02} · PhotoCraft</span>
      <h2>{title}</h2><p>{escape(data['goal'])}</p>
      <div class="chips"><span>{escape(item['skill'])}</span><span>45 минут</span><span>Шагов · {count}</span></div></div>
      <nav class="workshop-jumps" aria-label="В этом уроке"><a href="#result">Образец</a><a href="#files">Файлы</a>{video_link}<a href="#step-1">Шаги</a><a href="#review">Самопроверка</a></nav>
      <section id="result" class="model-card photo-result">
        <div class="comparison">
          <div class="versions" role="group" aria-label="Этапы работы">{versions}</div>
          <figure><img src="{asset(final)}" alt="{title} · {escape(views[final])}"></figure>
        </div>
        <div id="files"><h3>С чего начать</h3><p>{start}</p>
          <div class="file-list">{files}</div>
          <details><summary>Как сохранить работу и PNG?</summary>
            <p>Перед первой правкой выбери «Файл» → «Сохранить как…». Дай копии своё имя, например «Урок-{number:02}.pcraft», и выбери формат PhotoCraft. Дальше нажимай Ctrl+S после каждого шага.</p>
            <p>Для показа выбери «Файл» → «Экспорт» → «Быстрый экспорт в PNG». В PNG останется одна картинка. Чтобы продолжить работу со слоями, открой .pcraft.</p>
          </details>
          <details><summary>Не получается? Что проверить</summary>
            <p><strong>Нет нужной кнопки.</strong> Нажми «Где найти» в шаге. Значок слева может меняться. Щёлкни по нему правой кнопкой, чтобы увидеть всю группу.</p>
            <p><strong>Кисть не рисует.</strong> Открой «Окно» → «Слои». Проверь глазок, выбранную строку и непрозрачность кисти. Для рисунка нажми миниатюру изображения, для маски — миниатюру маски.</p>
            <p><strong>Меняется только часть холста.</strong> Если пунктир больше не нужен, сними выделение (Ctrl+D). Последнее действие можно отменить (Ctrl+Z).</p>
          </details>
          <details><summary>Посмотреть готовый проект</summary><p>Открой образец отдельно и сравни порядок слоёв со своим.</p>
          <a href="{asset(key+'.pcraft')}" download>↓ {key}.pcraft</a></details>
        </div>
      </section>
{video}{gradient_demo(key)}
      <div class="photo-guide"><strong>По шагам</strong> Нажми на значок, чтобы увидеть кнопку в PhotoCraft, или на подпись, чтобы перейти к шагу. <a href="tools.html?from={key}">Все инструменты ↗</a></div>
      <nav class="tool-route" aria-label="Перейти к шагу">{route}</nav>
      {steps}
      <section class="practice-card" id="practice"><span class="eyebrow">Попробуй сам</span><h3>{text}</h3>
      <details><summary>Нужна подсказка?</summary><p>{hint}</p></details></section>
      <section class="model-card workshop-question"><span class="eyebrow">Проверь себя</span>
      <h3>{escape(question)}</h3><div class="workshop-answers">{choices}</div><p role="status" hidden></p></section>
      <section class="model-card workshop-review" id="review" data-message="Можно показывать работу преподавателю. Он отметит зачёт в профиле.">
      <h3>Перед показом</h3>{checks}<p role="status">Отметь, что получилось. Зачёт ставит преподаватель.</p></section>
      <details class="draft-note"><summary>Преподавателю · материалы и проверка</summary>
      <p>Проекты подготовлены через MCP в PhotoCraft 0.24.6. Пейзаж, лиса и рыбы созданы генератором для практики. В подсказках используются снимки редактора и условные значки. Файлы проверены повторным открытием. Не все действия проверены вручную.</p></details>
      <nav class="lesson-pager" aria-label="Переход между уроками"></nav>
    </article>
  </div>"""


def layout(title, body, glossary=False):
    scripts = '' if glossary else """
<script src="/js/solidcraft-screenshot-zoom.js?v=4" defer></script>
<script type="module" src="/js/solidcraft-course.js?v=2"></script>
<script type="module" src="/js/solidcraft/workshop.js"></script>"""
    return f"""<!doctype html>
<!-- Generated by scripts/build_photocraft.py. Edit server/photocraft instead. -->
<html lang="ru">
<head>
  <meta charset="utf-8"><script src="/js/theme.js"></script><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)} · PhotoCraft — Кружок робототехники</title>
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="/css/style.css?v=29">
  <link rel="stylesheet" href="/css/solidcraft-course.css?v=29">
  <link rel="stylesheet" href="/css/solidcraft-workshop.css?v=29">
  <link rel="stylesheet" href="/css/photocraft.css?v=29">
  <link rel="stylesheet" href="/css/theme.css">
</head>
<body><div id="site-header"></div>
<main class="model-course photo-course">
  <nav class="crumbs" aria-label="Хлебные крошки"><a href="/lessons/index.html">Все уроки</a></nav>
  <header class="model-header">
    <div><span class="eyebrow">PhotoCraft · Вводное занятие и {len(ITEMS)} урока</span><h1>2D-графика и дизайн</h1>
    <p>Исследуй панели редактора. Рисуй, меняй цвета и собирай свою коллекцию иллюстраций.</p></div>
    <img src="/assets/img/course-icon-photocraft.webp" width="116" height="116" alt="">
  </header>
{body}
</main>
<dialog class="tool-map" aria-labelledby="map-title">
  <header><h2 id="map-title"></h2><form method="dialog"><button autofocus>Закрыть ×</button></form></header>
  <p class="map-path"></p>
  <div class="map-frame"><img src="{asset('interface.jpg')}" alt="Окно PhotoCraft с открытым документом"><i></i></div>
  <div class="map-detail"><div class="map-crop"><i></i></div><p></p></div>
  <small>PhotoCraft 0.24.6 · Если панель справа закрыта, открой «Окно» → «Слои». Значок группы зависит от последнего выбора.</small>
</dialog>
<div id="site-footer"></div>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="/js/main.js"></script>{scripts}
<script src="/js/photocraft.js" defer></script>
</body></html>
"""


def build(check):
    def write(name, text):
        path = SITE / name
        if check:
            if not path.is_file() or path.read_text(encoding="utf-8") != text:
                raise SystemExit(f"Обновите {name} через python scripts/build_photocraft.py")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")

    asset("panel-gradient.jpg")
    for key, data in TOOLS.items():
        write(f"assets/tools/{key}.svg", f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <rect width="24" height="24" rx="5" fill="#242b40"/>
  <path d="{data['path']}" transform="translate(2 2) scale(.833)" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
""")
    write(INTRO["page"], layout(INTRO["title"], orientation()))
    for number, item in enumerate(ITEMS, 1):
        write(item["page"], layout(item["title"], lesson(item, number)))
    links = f'<a data-key="interface" href="{INTRO["page"]}#lesson">{escape(INTRO["title"])}</a>'
    links += "".join(f'<a data-key="{i["id"].split(":")[1]}" href="{i["page"]}#lesson">{escape(i["title"])}</a>' for i in ITEMS)
    reference = "".join(tool(key, True) for key in TOOLS)
    body = f"""<nav class="workshop-jumps" id="back">{links}</nav>
    <h2>Инструменты курса</h2>
    <p>В центре окна — холст, слева — инструменты, сверху — настройки, справа — слои.
    Нажми «Где найти», чтобы увидеть расположение на снимке окна. Правой кнопкой мыши можно открыть группу инструментов.</p>
    <label class="tool-search">Найти инструмент <input type="search" placeholder="Например, маска"></label>
    <p hidden role="status">Ничего не найдено. Попробуй другое слово.</p>
    <div class="tool-grid">{reference}</div>"""
    write("tools.html", layout("Инструменты", body, True))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    build(parser.parse_args().check)
