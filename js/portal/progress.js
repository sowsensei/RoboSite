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

function createTabs(target, sections) {
  const bar = element("div", "progress-tabs");
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-label", "Направления обучения");
  target.append(bar);
  const tabs = [];
  const dialog = target.closest("dialog");

  function select(index, focus) {
    tabs.forEach(({ button, panel }, i) => {
      button.setAttribute("aria-selected", String(index === i));
      button.tabIndex = index === i ? 0 : -1;
      panel.hidden = index !== i;
    });
    if (dialog) dialog.scrollTop = 0;
    if (focus) tabs[index].button.focus({ preventScroll: true });
  }

  return sections.map((section, index) => {
    const button = element("button", "progress-tab");
    button.type = "button";
    button.id = "progress-tab-" + section.id;
    button.setAttribute("role", "tab");
    const count = element("span", "tab-count");
    button.append(element("span", "", section.tab_title || section.title), count);
    bar.append(button);
    const panel = element("section", "portal-progress-group");
    panel.id = "progress-panel-" + section.id;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    button.setAttribute("aria-controls", panel.id);
    target.append(panel);
    tabs.push({ button, panel });
    button.onclick = () => select(index, true);
    button.onkeydown = (event) => {
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (typeof next !== "number") return;
      event.preventDefault();
      select(next, true);
    };
    if (index === sections.length - 1) select(0, false);
    return {
      panel,
      update(done, total) {
        const complete = total > 0 && done === total;
        button.classList.toggle("is-complete", complete);
        count.textContent = (complete ? "✓ " : "") + done + " / " + total;
        return complete;
      },
    };
  });
}

export function renderProgress(target, sections, mark) {
  const tabs = mark ? createTabs(target, sections) : [];
  for (const [index, section] of sections.entries()) {
    const tab = tabs[index];
    const card = tab?.panel ?? element("article", "profile-track");
    const heading = element("h3", "achievement-heading");
    const title = element("span", "", section.title);
    heading.append(title);
    card.append(heading);
    if (!tab) target.append(card);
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
      const complete = tab.update(marks.filter((item) => item.checked).length, marks.length);
      heading.classList.toggle("is-complete", complete);
      title.textContent = section.title + (complete ? " · выполнено" : "");
      heading.replaceChildren(title, tokenBadge(earned + " / " + possible));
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
          element("span", "", group.title + " · " + done + " / " + itemsState.length),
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
        }
        if (entry.tokens) label.append(badge);
        refresh();
        box.append(label);
        if (group.lessons) box.append(lessonsPanel(group));
        grid.append(box);
      }
      if (grouped) updateGroup();
    }
    if (mark) updateHeading();
  }
}
