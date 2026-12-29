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
  summary.append(meter(group.title, done, total));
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

export const courses = {
  start: "Старт", scratch: "Scratch", python: "Python", lego: "LEGO EV3",
  solidcraft: "SolidCraft", photocraft: "PhotoCraft", wordcraft: "WordCraft", printing: "3D-печать", typing: "Зачёт по печати",
};

export function courseIcon(id) {
  if (id === "typing") {
    const keyboard = element("span", "course-icon keyboard-icon", "⌨");
    keyboard.setAttribute("aria-hidden", "true");
    return keyboard;
  }
  const icon = element("img", "course-icon");
  const file = { solidcraft: "model", printing: "print" }[id] || id;
  icon.src = "/assets/img/course-icon-" + file + ".webp";
  icon.alt = "";
  return icon;
}

export function meter(title, done, total) {
  const bar = element("progress", "lesson-meter");
  bar.max = total;
  bar.value = done;
  bar.setAttribute("aria-label", title);
  return bar;
}

export function track(target, id, note, open = false) {
  const panel = element("details", "course-track");
  panel.open = open;
  const summary = element("summary", "track-summary");
  summary.append(courseIcon(id), element("b", "", courses[id]), typeof note === "string" ? element("span", "track-note", note) : note);
  const card = element("div", "track-content");
  panel.append(summary, card);
  target.append(panel);
  return card;
}

export function renderProgress(target, sections, mark, current) {
  for (const section of sections) {
    const score = element("span", "track-score");
    const card = track(target, section.id, score, section.id === current);
    if (mark) card.classList.add("portal-progress-group");
    const lessons = section.groups.flatMap(group => group.lessons || []);
    const reward = tokenBadge("");
    score.after(reward);
    const heading = element("div", "achievement-heading");
    card.append(heading);
    if (section.path && !mark) {
      const open = element("a", "course-open", "Открыть курс →");
      open.href = section.path;
      card.append(open);
    }
    const entries = [];
    const marks = [];
    function updateHeading() {
      const possible = entries.reduce((sum, x) => sum + x.tokens, 0);
      const earned = entries.reduce((sum, x) => sum + (x.checked ? x.tokens : 0), 0);
      const checked = marks.filter(item => item.checked).length;
      const complete = checked === marks.length;
      const done = lessons.length ? lessons.reduce((sum, l) => sum + l.done, 0) : checked;
      const total = lessons.length ? lessons.reduce((sum, l) => sum + l.total, 0) : marks.length;
      const unit = lessons.length ? "Задания" : "Работы";
      score.replaceChildren(meter(section.title, done, total), element("strong", "", unit + " " + done + " / " + total));
      heading.classList.toggle("is-complete", complete);
      heading.textContent = "Зачтено преподавателем · " + checked + " / " + marks.length;
      reward.lastChild.textContent = "Токены " + earned + " из " + possible;
      reward.title = "Заработано в разделе: " + earned + ". Можно заработать ещё: " + (possible - earned);
    }
    for (const group of section.groups) {
      const grid = element(
        "div",
        mark ? "portal-achievement-grid" + (group.lessons ? " lesson-grid" : "") : "",
      );
      const grouped = group.items && group.reward;
      const award = grouped && { tokens: group.reward.tokens, checked: group.reward.credited > 0 };
      const itemsState = [];
      const summary = element("summary", "group-summary");
      function updateGroup() {
        const done = itemsState.filter((entry) => entry.checked).length;
        summary.replaceChildren(
          element("span", "", group.title),
          meter(group.title, done, itemsState.length),
          element("strong", "", done + " / " + itemsState.length),
          tokenBadge(award.checked ? "✓ " + award.tokens : "+" + award.tokens),
        );
        summary.classList.toggle("is-credited", award.checked);
      }
      if (grouped) {
        entries.push(award);
        const panel = element("details", "group-award");
        const note = element(
          "p",
          "profile-muted",
          "Награда за все работы раздела. Зачёт ставит преподаватель.",
        );
        panel.append(summary, note, grid);
        card.append(panel);
      } else card.append(grid);
      const items = group.lessons
        ? [{ id: group.mark_id, title: group.title, checked: group.checked, tokens: group.reward.tokens }]
        : group.items;
      for (const item of items) {
        const entry = { checked: item.checked, tokens: item.tokens || 0 };
        marks.push(entry);
        if (grouped) itemsState.push(entry);
        else entries.push(entry);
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
              const credited = await mark(item.id, input.checked);
              entry.checked = input.checked;
              if (grouped) {
                award.checked = credited > 0;
                updateGroup();
              }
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
        if (section.path && !item.page) label.append(element("small", "profile-muted", "Урок на занятии"));
        if (!mark && section.path && item.page) {
          const open = element("a", "course-task", item.title);
          open.href = section.path + item.page;
          line.replaceChildren(entry.checked ? "✓ " : "○ ", open);
          if (item.opened && !entry.checked) label.append(element("small", "profile-muted", "Открывали"));
        }
        if (entry.tokens) label.append(badge);
        refresh();
        box.append(label);
        if (group.lessons) box.append(lessonsPanel(group));
        grid.append(box);
      }
      if (grouped) updateGroup();
    }
    updateHeading();
  }
}
