"""Shared SolidCraft tool cards, lesson markers and the illustrated glossary."""

import json
import re
from html import escape
from pathlib import Path
from string import Template
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "server/solidcraft/tools"
ICONS = ROOT / "lessons/solidcraft/assets/tools"
TOOLS = json.loads((SOURCE / "catalog.json").read_text(encoding="utf-8"))
MARKER = re.compile(r"\[\[tool:([^\]\n]+)\]\]")


def icon(key):
    if key not in TOOLS:
        raise ValueError(f"Unknown SolidCraft tool: {key}")
    return f'<img class="tool-symbol" src="/lessons/solidcraft/assets/tools/{key}.svg" width="64" height="64" alt="">'


def parts(token):
    key, _, label = token.partition("|")
    return icon(key), escape(label or TOOLS[key]["name"])


def expand_tools(html):
    def inline(match):
        image, label = parts(match[1])
        return f'<span class="inline-tool">{image}<b>{label}</b></span>'

    result = MARKER.sub(inline, html)
    if "[[tool:" in result:
        raise ValueError("Malformed SolidCraft tool marker")
    return result


def route(spec):
    cards = []
    for token in spec["tools"]:
        image, label = parts(token)
        cards.append(f"<li>{image}<span>{label}</span></li>")
    if not cards:
        raise ValueError("Empty SolidCraft tool route")
    return f'<p>{escape(spec["intro"])}</p><ol class="tool-route">{"".join(cards)}</ol>'


def glossary():
    groups = {}
    if set(TOOLS) != {file.stem for file in ICONS.glob("*.svg")}:
        raise ValueError("SolidCraft SVG files and catalog.json must match")
    for key, tool in TOOLS.items():
        if not re.fullmatch("[a-z][a-z0-9-]*", key):
            raise ValueError(key)
        svg = ElementTree.parse(ICONS / f"{key}.svg").getroot()
        if svg.get("viewBox") != "0 0 64 64" or svg.findtext("{*}title") != tool["name"]:
            raise ValueError(f"Check viewBox and title in {key}.svg")
        groups.setdefault(tool["section"], []).append(
            f'<li id="{key}">{icon(key)}<div><strong>{escape(tool["name"])}</strong>'
            f"<p>{escape(tool['tip'])}</p></div></li>"
        )
    content = "\n".join(
        f'<section><h2>{escape(title)}</h2><ul class="tool-list">{"".join(cards)}</ul></section>'
        for title, cards in groups.items()
    )
    template = Template((SOURCE / "glossary.html.in").read_text(encoding="utf-8"))
    return template.substitute(content=content)
