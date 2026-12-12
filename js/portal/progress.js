import { tokenBadge } from "./ui.js";

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function lessonsPanel(group) {
  const panel = element("details", "profile-progress-item lesson-breakdown");
  const done = group.lessons.reduce((sum, l) => sum + l.done, 0);
  const total = group.lessons.reduce((sum, l) => sum + l.total, 0);
  const summary = element("summary", "", "Задания · " + done + " / " + total);
  const bar = element("progress", "lesson-meter");
  bar.max = total;
  bar.value = done;
  bar.setAttribute("aria-label", group.title);
  summary.append(bar);
  panel.append(summary);
  for (const lesson of group.lessons) {
    const row = element("div", "profile-lesson");
    row.append(
      element("span", "", (lesson.completed ? "✓ " : lesson.done ? "◐ " : "○ ") + lesson.title),
      element("strong", "", lesson.done + " / " + lesson.total),
    );
    panel.append(row);
  }
  return panel;
}

export function renderProgress(target, sections, mark) {
  for (const section of sections) {
    const card = element(mark ? "section" : "article", mark ? "portal-progress-group" : "profile-track");
    const heading = element("h3", "achievement-heading");
    const title = element("span", "", section.title);
    heading.append(title);
    card.append(heading);
    target.append(card);
    const entries = [];
    function updateHeading() {
      const possible = entries.reduce((sum, x) => sum + x.tokens, 0);
      const earned = entries.reduce((sum, x) => sum + (x.checked ? x.tokens : 0), 0);
      const complete = entries.length > 0 && entries.every((x) => x.checked);
      heading.classList.toggle("is-complete", complete);
      title.textContent = section.title + (complete ? " · выполнено" : "");
      heading.replaceChildren(title, tokenBadge(earned + " / " + possible));
    }
    for (const group of section.groups) {
      const grid = element(
        "div",
        mark ? "portal-achievement-grid" + (group.lessons ? " lesson-grid" : "") : "",
      );
      card.append(grid);
      const items = group.lessons
        ? [{ id: group.mark_id, title: group.title, checked: group.checked, tokens: group.reward.tokens }]
        : group.items;
      for (const item of items) {
        const entry = { checked: item.checked, tokens: item.tokens || 0 };
        entries.push(entry);
        const box = element("div", group.lessons ? "portal-stage-card" : "");
        const label = element(
          mark ? "label" : "div",
          mark ? "teacher-check portal-achievement" : "profile-progress-item",
        );
        label.classList.toggle("is-done", item.checked);
        const line = element("span", "achievement-label-row");
        const badge = tokenBadge("");
        function refresh() {
          label.classList.toggle("is-done", entry.checked);
          badge.lastChild.textContent = entry.checked
            ? entry.tokens + " / " + entry.tokens
            : "+" + entry.tokens;
        }
        if (mark) {
          const input = element("input", "");
          input.type = "checkbox";
          input.checked = item.checked;
          input.onchange = async () => {
            input.disabled = true;
            try {
              await mark(item.id, input.checked);
              entry.checked = input.checked;
              refresh();
              updateHeading();
            } catch (error) {
              input.checked = entry.checked;
              alert(error.message);
            } finally {
              input.disabled = false;
            }
          };
          line.append(input);
        }
        line.append(element("span", "", (mark ? "" : entry.checked ? "✓ " : "○ ") + item.title));
        label.append(line);
        if (entry.tokens) label.append(badge);
        refresh();
        box.append(label);
        if (group.lessons) box.append(lessonsPanel(group));
        grid.append(box);
      }
    }
    if (mark) updateHeading();
  }
}
