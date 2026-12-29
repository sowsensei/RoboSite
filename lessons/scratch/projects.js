import {
  api,
  teacher,
  owner,
  labels,
  lessons,
  el,
  button,
  $,
  create,
  editor,
  date,
  encode,
  download,
} from "./workspace.js";

async function start() {
  if (!teacher) {
    location.replace("./");
    return;
  }
  const { projects, stages } = await api({ owner });
  const grid = $("grid");
  $("status").textContent = "";
  $("home").href = "/admin.html";
  $("home").textContent = "Админка";
  const { users } = await fetch("/api/admin/users").then((r) => r.json());
  const name = (u) => u.last + " " + u.first + " " + u.middle;
  $("heading").textContent = "Работы Scratch";
  const selected = new Set(owner ? [owner] : []);
  const stage = el("select", "", $("actions"), { ariaLabel: "Этап Flappy Bird" });
  for (const [key, text] of Object.entries(stages)) el("option", text, stage, { value: key });
  button("Выдать этап Flappy Bird выбранным", $("actions"), async () => {
    const recipients = users.filter((u) => selected.has(u.id));
    if (!recipients.length) throw new Error("Сначала отметьте учеников в таблице.");
    const key = stage.value;
    const current = (u) => projects.find((p) => p.owner === u.id && p.lesson === "flappy" && !p.archived);
    const count = recipients.filter(current).length;
    if (
      !confirm(
        "Выдать этап «" +
          stages[key] +
          "»? Учеников: " +
          recipients.length +
          ". Будет заменено проектов: " +
          count +
          ". Предыдущие версии останутся в истории.",
      )
    )
      return;
    const errors = [];
    for (const u of recipients) {
      const p = current(u);
      try {
        await api(
          p
            ? { action: "template", id: p.id, revision: p.revision, stage: key }
            : { action: "create", owner: u.id, stage: key },
          true,
        );
      } catch (e) {
        errors.push(name(u) + " — " + e.message);
      }
    }
    if (errors.length) alert(errors.join("\n"));
    location.reload();
  });
  const table = el("table", "", grid);
  const head = el("tr", "", table);
  for (const text of ["Выбор", "Ученик", ...Object.values(lessons)]) el("th", text, head);
  for (const u of users.filter((u) => !owner || u.id === owner)) {
    const tr = el("tr", "", table);
    const check = el("input", "", el("td", "", tr), { type: "checkbox", ariaLabel: name(u) });
    check.checked = selected.has(u.id);
    check.onchange = () => (check.checked ? selected.add(u.id) : selected.delete(u.id));
    const href = "?owner=" + encodeURIComponent(u.id);
    el("a", name(u), el("td", "", tr), { href });
    const list = projects.filter((p) => p.owner === u.id && !p.archived);
    for (const lesson of Object.keys(lessons)) {
      const p = list.find((p) => p.lesson === lesson);
      const td = el("td", "", tr);
      if (p) el("a", labels[p.state], td, { href: editor(p.id), className: p.state });
      else button("Начать", td, () => create({ lesson, owner: u.id }));
    }
    if (owner) {
      const old = projects.filter((p) => p.owner === u.id && (p.archived || p.lesson === "atelier"));
      if (old.length) {
        const details = el("details", "", $("filters"));
        el("summary", "Ранее сохранённые работы", details);
        for (const p of old) {
          button("Скачать · " + p.title + " · " + date(p.updated), details, async () => {
            const result = await api({ id: p.id, action: "file" });
            if (result.file) download(result.file, p.title);
            else alert("Нет сохранений.");
          });
        }
      }
    }
  }
  if (!owner) return;
  el("a", "Все ученики", $("actions"), { href: "projects.html" });
  const actions = $("actions");
  const file = el("input", "", actions, { type: "file", accept: ".sb3", hidden: true });
  const select = el("select", "", actions, { ariaLabel: "Куда импортировать" });

  for (const [key, title] of Object.entries(lessons)) el("option", title, select, { value: key });
  button("Выдать заготовку .sb3", actions, () => file.click());
  file.onchange = async () => {
    try {
      const f = file.files[0];
      if (!f) return;
      const lesson = select.value;
      const previous = projects.find((p) => lesson && p.lesson === lesson && !p.archived);
      const body = await encode(f);
      if (previous) {
        if (!confirm("Заменить проект заготовкой? Текущая версия останется в истории.")) return;
        await api({ ...ref(previous), action: "template", file: body }, true);
        location.reload();
      } else await create({ lesson, title: lessons[lesson] || f.name.slice(0, -4), file: body });
    } catch (e) {
      alert(e.message);
    } finally {
      file.value = "";
    }
  };
  const ref = (p) => ({ id: p.id, revision: p.revision });
}
start().catch((e) => ($("status").textContent = e.message));
