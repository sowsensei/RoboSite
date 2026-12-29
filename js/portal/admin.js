import { initCalendar } from "./calendar.js?v=1";
import { portal, $, status, request, tokenBadge, button } from "./ui.js";
import { renderProgress, courses, courseIcon, meter, track } from "./progress.js?v=7";
var tokenUser = null;
async function showActivity(user) {
  var data = await request("/api/admin/activity/" + encodeURIComponent(user.id));
  $("activity-title").textContent = "Прогресс: " + user.first + " " + user.last;
  var list = $("activity-list");
  list.replaceChildren();
  if (!$("activity-dialog").open) $("activity-dialog").showModal();
  var tokens = document.createElement("p");
  tokens.textContent = "Заработано токенов: " + data.tokens.earned;
  const balance = document.createElement("div");
  balance.className = "progress-balance";
  list.append(balance);
  var extra = button("+ Начислить токены", function () {
    tokenUser = user;
    $("activity-dialog").close();
    $("tokens-form").reset();
    status($("tokens-form"), "");
    $("tokens-title").textContent = "Дополнительные токены: " + user.first + " " + user.last;
    $("tokens-dialog").showModal();
  });
  const projects = document.createElement("a");
  projects.href = "/lessons/scratch/projects.html?owner=" + encodeURIComponent(user.id);
  projects.textContent = "Работы Scratch";
  balance.append(tokens, projects, extra);
  renderProgress(list, data.teacher_progress.sections, async (item, checked) => {
    const inputs = list.querySelectorAll("input");
    inputs.forEach(input => input.disabled = true);
    try {
      const result = await portal.post("/api/admin/progress-mark", { id: user.id, item, checked });
      tokens.textContent = "Заработано токенов: " + result.earned;
      await loadUsers().catch((error) => alert(error.message));
      return result.credited;
    } finally {
      inputs.forEach(input => input.disabled = false);
    }
  }, user.last_activity?.course);
  const course = user.last_activity?.course;
  if (course && !data.teacher_progress.sections.some(section => section.id === course)) {
    const card = track(list, course, "Последнее занятие", true);
    card.textContent = user.last_activity.detail;
    list.insertBefore(card.parentNode, balance.nextSibling);
  }
  $("activity-dialog").scrollTop = 0;
}
async function showEvents(user) {
  var data = await request("/api/admin/activity/" + encodeURIComponent(user.id));
  $("events-title").textContent = "Действия: " + user.first + " " + user.last;
  var list = $("events-list");
  list.replaceChildren();
  if (!$("events-dialog").open) $("events-dialog").showModal();
  if (!data.events.length && !data.progress.length && !data.typing_results.length && !data.ledger.length) {
    var empty = document.createElement("p");
    empty.textContent = "Пока нет сохранённой активности.";
    list.append(empty);
    return;
  }
  data.progress.forEach(function (item) {
    if (item.kind === "python") return;
    var p = document.createElement("p");
    try {
      var value = JSON.parse(item.payload);
      p.textContent =
        "Тренажёр печати: завершено тренировок — " +
        (Number(value.sessions) || 0) +
        ", лучший результат — " +
        (Number(value.bestCpm) || 0) +
        " знаков/мин.";
    } catch (_) {
      p.textContent = "Прогресс сохранён.";
    }
    list.append(p);
  });
  if (data.typing_results.length) {
    var heading = document.createElement("h3");
    heading.textContent = "Зачёты по печати";
    list.append(heading);
  }
  data.typing_results.forEach(function (item) {
    var row = document.createElement("div");
    row.className = "portal-progress-row";
    var text = document.createElement("span");
    text.textContent =
      new Date(item.created * 1000).toLocaleString("ru-RU") +
      " — " +
      item.cpm +
      " зн/мин" +
      (item.accuracy == null ? "" : " · точность " + item.accuracy + "%") +
      " · " +
      item.chars +
      " знаков за " +
      Math.round(item.elapsed) +
      " с · " +
      (item.language === "ru" ? "русский" : "английский") +
      " · сложность " +
      item.difficulty +
      (item.visible ? "" : " · снят с рейтинга");
    row.append(
      text,
      button(item.visible ? "Снять с рейтинга" : "Вернуть в рейтинг", async function () {
        try {
          await portal.post("/api/admin/typing-status", {
            id: user.id,
            result_id: item.id,
            visible: !item.visible,
          });
          await showEvents(user);
        } catch (error) {
          alert(error.message);
        }
      }),
    );
    list.append(row);
  });
  if (data.events.length) {
    var eventHeading = document.createElement("h3");
    eventHeading.textContent = "Действия";
    list.append(eventHeading);
  }
  data.events.forEach(function (item) {
    var p = document.createElement("p");
    p.textContent = new Date(item.created * 1000).toLocaleString("ru-RU") + " — " + item.detail;
    list.append(p);
  });
}
function hideCode() {
  if (!$("student-code")) return;
  $("student-code").type = "password";
  $("student-code").value = "••••-••••";
  $("show-code").setAttribute("aria-pressed", "false");
  $("show-code").setAttribute("aria-label", "Показать код");
  $("show-code").title = "Показать код";
}
function openStudent(user) {
  var form = $("student-form");
  form.reset();
  status(form, "");
  hideCode();
  $("student-id").value = user ? user.id : "";
  if (user)
    ["first", "last", "middle", "birth"].forEach(function (key) {
      $(key).value = user[key];
    });
  $("student-dialog-title").textContent = user ? "Редактировать ученика" : "Добавить ученика";
  $("student-code-area").hidden = !user;
  $("student-dialog").showModal();
  $("first").focus();
}
function activityText(event) {
  return event.detail
    .replace(/^Открыт раздел: /, "Открыто · ")
    .replace(/ [—·] (Кружок робототехники|Scratch|LEGO( EV3)?)$/i, "")
    .replace(/^Преподаватель подтвердил: .* · /, "Зачтено · ")
    .replace(/^Преподаватель отменил: .* · /, "Зачёт отменён · ")
    .replace(/^Python: выполнено заданий — (\d+), урок /, "Выполнено заданий · $1 · ");
}

function filterStudents() {
  const words = $("student-search").value.toLowerCase().trim().split(/\s+/);
  const course = $("student-course").value;
  let visible = 0;
  for (const row of $("students").querySelectorAll(".portal-student")) {
    row.hidden = (course && row.dataset.course !== course) || !words.every(w => row.dataset.name.includes(w));
    if (!row.hidden) visible++;
  }
  $("students-empty").hidden = visible > 0;
}

async function loadUsers() {
  const { users } = await request("/api/admin/users");
  const list = $("students");
  list.innerHTML = '<div class="student-columns student-head"><span>Ученик</span><span>Зачтено</span><span>Последнее занятие</span><span>Когда</span></div><p id="students-empty"></p>';
  $("students-empty").textContent = users.length ? "Ученики не найдены." : "Пока нет учеников.";
  for (const user of users) {
    const row = document.createElement("div");
    row.className = "student-columns portal-student";
    const fullName = [user.last, user.first, user.middle].filter(Boolean).join(" ");
    const event = user.last_activity;
    row.dataset.name = fullName.toLowerCase();
    row.dataset.course = event?.course || "";
    const name = button(fullName, () => showActivity(user).catch(e => alert(e.message)));
    name.className = "student-name";
    const portrait = document.createElement("span");
    portrait.className = "avatar-sprite leaderboard-avatar avatar-" +
      (user.avatar === "uploaded" ? "robot" : user.avatar);
    portal.decorateAvatar(portrait, user.effect);
    portrait.setAttribute("aria-hidden", "true");
    name.prepend(portrait);
    name.title = "Открыть прогресс · " + user.birth + " · Возраст " + user.age;
    if (!user.active) name.append(" · доступ отключён");

    const score = document.createElement("strong");
    score.className = "student-summary";
    score.append(user.completed_count + " / " + user.total_count,
      meter("Зачтено преподавателем", user.completed_count, user.total_count));
    const recent = document.createElement("div");
    recent.className = "student-recent";
    const time = document.createElement("time");
    time.textContent = "—";
    if (event) {
      const date = new Date(event.created * 1000);
      const today = new Date();
      time.dateTime = date.toISOString();
      time.title = date.toLocaleString("ru-RU");
      time.textContent = date.toDateString() === today.toDateString()
        ? date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
        : date.toLocaleDateString("ru-RU", { day: "numeric", month: "short",
            year: date.getFullYear() === today.getFullYear() ? undefined : "2-digit" });
      if (event.course) recent.append(courseIcon(event.course));
      const info = document.createElement("div");
      const detail = document.createElement("small");
      detail.textContent = activityText(event);
      info.append(courses[event.course] || "Занятие", detail);
      recent.append(info);
    } else recent.textContent = "Пока нет занятий";

    const menu = document.createElement("details");
    menu.className = "student-menu";
    const trigger = document.createElement("summary");
    trigger.textContent = "•••";
    trigger.setAttribute("aria-label", "Действия · " + fullName);
    const actions = document.createElement("div");
    actions.append(
      button("Изменить", () => openStudent(user)),
      button("Журнал действий", () => showEvents(user).catch(e => alert(e.message))),
      button(user.active ? "Отключить" : "Включить", async () => {
        try {
          await portal.post("/api/admin/status", { id: user.id, active: !user.active });
          await loadUsers();
        } catch (e) {
          alert(e.message);
        }
      }),
    );
    actions.onclick = () => { menu.open = false; };
    menu.append(trigger, actions);
    row.append(name, score, recent, time, menu);
    list.append(row);
  }
  filterStudents();
}

export function initAdmin() {
  $("admin-login").hidden = true;
  $("admin-area").hidden = false;
  initCalendar();
  for (const [id, title] of Object.entries(courses)) {
    $("student-course").add(new Option(title, id));
  }
  $("student-search").oninput = filterStudents;
  $("student-course").onchange = filterStudents;
  document.addEventListener("click", event => {
    for (const menu of document.querySelectorAll(".student-menu[open]")) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });
  document.addEventListener("keydown", event => {
    const menu = document.querySelector(".student-menu[open]");
    if (event.key === "Escape" && menu) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  loadUsers().catch((e) => alert(e.message));
  $("add-student").addEventListener("click", function () {
    openStudent(null);
  });
  document.querySelectorAll("[data-close]").forEach(function (close) {
    close.addEventListener("click", function () {
      $(close.dataset.close).close();
    });
  });
  $("student-dialog").addEventListener("close", hideCode);
  $("show-code").addEventListener("click", async function () {
    if ($("show-code").getAttribute("aria-pressed") === "true") {
      hideCode();
      return;
    }
    try {
      var result = await portal.post("/api/admin/reveal-code", { id: $("student-id").value });
      $("student-code").type = "text";
      $("student-code").value = result.code;
      $("show-code").setAttribute("aria-pressed", "true");
      $("show-code").setAttribute("aria-label", "Скрыть код");
      $("show-code").title = "Скрыть код";
    } catch (error) {
      status($("student-form"), error.message);
    }
  });
  $("reset-code").addEventListener("click", async function () {
    if (!confirm("Выдать новый код? Старый код и активные сессии перестанут работать.")) return;
    try {
      await portal.post("/api/admin/reset-code", { id: $("student-id").value });
      hideCode();
      status($("student-form"), "Новый код создан. Нажмите на глаз, чтобы показать его.");
    } catch (error) {
      status($("student-form"), error.message);
    }
  });
  $("student-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    status(form, "");
    var payload = {
      id: $("student-id").value,
      first: $("first").value,
      last: $("last").value,
      middle: $("middle").value,
      birth: $("birth").value,
    };
    try {
      var result = await portal.post(payload.id ? "/api/admin/update" : "/api/admin/create", payload);
      if (result.id) {
        $("student-id").value = result.id;
        $("student-code-area").hidden = false;
        $("student-dialog-title").textContent = "Редактировать ученика";
        hideCode();
      }
      status(form, result.id ? "Ученик создан. Нажмите на глаз, чтобы показать код." : "Данные сохранены.");
      await loadUsers();
    } catch (error) {
      status(form, error.message);
    }
  });
  $("tokens-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.target;
    status(form, "");
    var amount = Number($("tokens-amount").value);
    try {
      var result = await portal.post("/api/admin/tokens", {
        id: tokenUser.id,
        amount: amount,
        reason: $("tokens-reason").value,
      });
      status(form, "Сохранено. Всего токенов: " + result.balance + ".");
      form.reset();
      await loadUsers();
    } catch (error) {
      status(form, error.message);
    }
  });
}
