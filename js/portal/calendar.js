import { $, request, button } from "./ui.js";
import { courses } from "./progress.js?v=6";

const monthName = new Intl.DateTimeFormat("ru", { month: "long", year: "numeric", timeZone: "UTC" });
const week = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const schedule = { 4: ["18:30", "19:30"], 6: ["11:00", "12:50"] };
const fullName = user => [user.last, user.first, user.middle].filter(Boolean).join(" ");
const isResult = event => event.kind === "python" || event.kind === "typing";
const isVisit = event => event.kind !== "teacher";

function node(tag, text, cls) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (cls) item.className = cls;
  return item;
}

function daysInMonth({ month, today }) {
  const [year, number] = month.split("-").map(Number);
  return Array.from({ length: new Date(Date.UTC(year, number, 0)).getUTCDate() }, (_, i) => {
    const day = i + 1;
    const iso = month + "-" + String(day).padStart(2, "0");
    const date = new Date(iso);
    const weekday = date.getUTCDay();
    const label = date.toLocaleDateString("ru", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    return { day, label, weekday, slot: schedule[weekday], today: iso === today, future: iso > today };
  });
}

function duringClass(day, event) {
  return day.slot && event.time >= day.slot[0] && event.time <= day.slot[1];
}

function matches(event, day, period, type, course) {
  if (course && event.course !== course) return false;
  if (type === "result" && !isResult(event)) return false;
  if (type === "teacher" && isVisit(event)) return false;
  switch (period) {
    case "class": return duringClass(day, event);
    case "extra": return !duringClass(day, event);
    case "other": return !day.slot;
    case "weekday": return day.weekday >= 1 && day.weekday <= 5;
    case "weekend": return day.weekday === 0 || day.weekday === 6;
    default: return true;
  }
}

function showDay(day, rows) {
  $("cal-title").textContent = day.label + " · " + (day.slot ? "Занятие " + day.slot.join("–") : "Без занятия");
  const list = $("cal-log");
  list.replaceChildren();
  for (const { user, cells } of rows) {
    const events = cells.get(day.day);
    if (!events) continue;
    list.append(node("h3", fullName(user)));
    for (const event of events) {
      const row = node("div", undefined, "cal-event");
      const time = node("time", event.time);
      const info = node("div");
      const type = !isVisit(event) ? "Зачёт преподавателя" : isResult(event) ? "Результат" : "Просмотр";
      const title = [courses[event.course], type, duringClass(day, event) ? "в часы занятия" : "вне расписания"];
      info.append(node("small", title.filter(Boolean).join(" · ")), node("div", event.detail));
      row.append(time, info);
      list.append(row);
    }
  }
  $("cal-dialog").showModal();
  $("cal-dialog").scrollTop = 0;
}

function dayCell(day, tag = "td") {
  const cell = node(tag);
  cell.classList.toggle("scheduled", Boolean(day.slot));
  cell.classList.toggle("today", day.today);
  cell.classList.toggle("future", day.future);
  return cell;
}

function render(data) {
  const days = daysInMonth(data);
  const words = $("cal-name").value.toLowerCase().trim().split(/\s+/);
  const period = $("cal-period").value;
  const type = $("cal-type").value;
  const course = $("cal-course").value;
  const teachers = type === "teacher";
  const byId = new Map(data.students.map(user => [user.id, { user, cells: new Map() }]));
  for (const event of data.events) {
    const row = byId.get(event.user);
    if (!row || !matches(event, days[event.day - 1], period, type, course)) continue;
    if (!row.cells.has(event.day)) row.cells.set(event.day, []);
    row.cells.get(event.day).push(event);
  }
  const rows = [...byId.values()].filter(({ user, cells }) =>
    words.every(w => fullName(user).toLowerCase().includes(w)) && (user.active || cells.size));
  for (const row of rows) {
    const events = [...row.cells.values()];
    row.visits = events.filter(group => group.some(isVisit)).length;
    row.results = events.filter(group => group.some(isResult)).length;
    row.marks = events.filter(group => group.some(e => !isVisit(e))).length;
    row.score = teachers ? row.marks : row.visits;
  }
  rows.sort((a,b) => b.score - a.score || b.results - a.results || fullName(a.user).localeCompare(fullName(b.user), "ru"));
  const active = rows.filter(r => r.score).length;
  const totals = $("cal-totals");
  const metric = { all: "Активны", result: "С результатом", teacher: "Получили зачёт" }[type];
  totals.replaceChildren(node("b", metric + " · " + active + " из " + rows.length));
  if (type === "all") {
    totals.append(node("span", "С результатом · " + rows.filter(r => r.results).length));
    totals.append(node("span", "С зачётом · " + rows.filter(r => r.marks).length));
  }
  const table = $("cal-grid");
  const head = node("thead");
  const line = node("tr");
  const people = node("th", teachers ? "Зачёты по дням" : "Учеников за день", "cal-person");
  people.append(node("small", "По числу дней ↓"));
  line.append(people, node("th", "Дни", "cal-score"));
  const counts = days.map(({ day }) => rows.filter(r => teachers ? r.cells.has(day) : r.cells.get(day)?.some(isVisit)).length);
  const peak = Math.max(1, ...counts);
  for (const day of days) {
    const cell = dayCell(day, "th");
    const count = counts[day.day - 1];
    const control = button("", () => showDay(day, rows));
    control.className = "cal-date";
    control.disabled = !rows.some(r => r.cells.has(day.day));
    control.title = day.label + " · " + (teachers ? "С зачётом" : "Активны") + " · " + count;
    control.setAttribute("aria-label", control.title);
    const bar = node("span", undefined, "cal-bar");
    bar.style.height = (count / peak * 36) + "px";
    control.append(node("small", day.future ? "" : count || "·"), bar, node("small", week[day.weekday]), node("b", day.day));
    cell.append(control);
    line.append(cell);
  }
  head.append(line);
  const body = node("tbody");
  for (const row of rows) {
    const tr = node("tr");
    const name = node("th", fullName(row.user), "cal-person");
    name.scope = "row";
    if (!row.user.active) name.append(node("small", "Доступ отключён"));
    tr.append(name, node("td", row.score, "cal-score"));
    for (const day of days) {
      const td = dayCell(day);
      const events = row.cells.get(day.day);
      if (events) {
        const result = events.some(isResult);
        const mark = events.some(e => !isVisit(e));
        const visit = events.some(isVisit);
        const cell = button(result ? "✓" : "", () => showDay(day, [row]));
        cell.className = result ? "result" : visit ? "visit" : "teacher";
        if (mark) cell.append(node("span", "★"));
        const labels = [fullName(row.user), day.label, result ? "Есть результат" : visit ? "Открыт урок" : "",
          mark ? "Зачёт преподавателя" : "", ...new Set(events.map(e => courses[e.course]))];
        cell.title = labels.filter(Boolean).join(" · ");
        cell.setAttribute("aria-label", cell.title);
        td.append(cell);
      }
      tr.append(td);
    }
    body.append(tr);
  }
  table.replaceChildren(head, body);
  $("cal-status").textContent = !rows.length ? "Ученики не найдены." :
    !rows.some(r => r.cells.size) ? "За этот месяц по выбранным условиям нет событий." : "";
}

export function initCalendar() {
  let data;
  let serial = 0;
  for (const [id, label] of Object.entries(courses)) $("cal-course").add(new Option(label, id));
  for (const id of ["cal-name", "cal-period", "cal-type", "cal-course"]) {
    $(id).oninput = () => { if (data) render(data); };
  }
  async function load(month = "current") {
    const ticket = ++serial;
    $("cal-status").textContent = "Загружаем календарь…";
    $("cal-content").hidden = true;
    $("cal-prev").disabled = $("cal-next").disabled = true;
    try {
      const response = await request("/api/admin/calendar/" + month);
      if (ticket !== serial) return;
      data = response;
      $("cal-month").textContent = monthName.format(new Date(data.month + "-01"));
      $("cal-prev").disabled = data.month === "1970-01";
      $("cal-next").disabled = data.month >= data.today.slice(0,7);
      render(data);
      $("cal-content").hidden = false;
      const scroll = document.querySelector(".cal-scroll");
      const today = $("cal-grid").querySelector("th.today");
      scroll.scrollLeft = today ? today.offsetLeft - scroll.clientWidth / 2 - 80 : 0;
    } catch {
      if (ticket === serial) $("cal-status").textContent = "Не удалось открыть календарь. Нажмите «Обновить».";
    }
  }
  function shift(delta) {
    const date = new Date(data.month + "-01");
    date.setUTCMonth(date.getUTCMonth() + delta);
    load(date.toISOString().slice(0, 7));
  }
  $("cal-prev").onclick = () => shift(-1);
  $("cal-next").onclick = () => shift(1);
  $("cal-today").onclick = () => load();
  $("cal-reload").onclick = () => load(data?.month);
  function switchView(show) {
    $("view-students").setAttribute("aria-pressed", String(!show));
    $("view-calendar").setAttribute("aria-pressed", String(show));
    $("roster").hidden = show;
    $("calendar").hidden = !show;
    $("add-student").hidden = show;
    if (show) load(data?.month);
  }
  $("view-students").onclick = () => switchView(false);
  $("view-calendar").onclick = () => switchView(true);
}
