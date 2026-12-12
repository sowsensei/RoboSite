import { portal, $, status, request, tokenBadge, button } from "./ui.js";
import { renderProgress } from "./progress.js";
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
  balance.append(tokens, extra);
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
  });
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
async function loadUsers() {
  var data = await request("/api/admin/users");
  const users = data.users;
  var list = $("students");
  list.replaceChildren();
  if (!users.length) {
    list.textContent = "Пока нет учеников.";
    return;
  }
  users.forEach(function (user) {
    var row = document.createElement("div");
    row.className = "portal-student";
    var info = document.createElement("div");
    var name = document.createElement("strong");
    name.textContent = [user.last, user.first, user.middle].filter(Boolean).join(" ");
    var details = document.createElement("div");
    details.textContent =
      "Дата рождения: " + user.birth + " · Возраст: " + user.age + (user.active ? "" : " · доступ отключён");
    var summary = document.createElement("div");
    summary.className = "student-summary";
    summary.textContent = "Подтверждено заданий: " + user.completed_count + " из " + user.total_count;
    var recent = document.createElement("div");
    recent.className = "student-last-activity";
    recent.textContent = user.last_activity
      ? "Последнее: " +
        new Date(user.last_activity.created * 1000).toLocaleString("ru-RU") +
        " — " +
        user.last_activity.detail
      : "Действий пока нет";
    info.append(name, details, summary, recent);
    var actions = document.createElement("div");
    actions.className = "portal-student-actions";
    actions.append(
      button("Изменить", function () {
        openStudent(user);
      }),
    );
    actions.append(
      button("Прогресс", function () {
        showActivity(user).catch(function (e) {
          alert(e.message);
        });
      }),
    );
    actions.append(
      button("Действия", function () {
        showEvents(user).catch(function (e) {
          alert(e.message);
        });
      }),
    );
    actions.append(
      button(user.active ? "Отключить" : "Включить", async function () {
        try {
          await portal.post("/api/admin/status", { id: user.id, active: !user.active });
          await loadUsers();
        } catch (e) {
          alert(e.message);
        }
      }),
    );
    row.append(info, actions);
    list.append(row);
  });
}
export function initAdmin() {
  $("admin-login").hidden = true;
  $("admin-area").hidden = false;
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
