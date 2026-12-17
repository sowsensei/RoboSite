import { portal, $, status, request, tokenBadge } from "./ui.js";
import { renderProgress, track } from "./progress.js?v=6";
export function initProfile(session) {
  if (session.role !== "student") {
    location.href = "/login.html";
    return;
  }
  $("profile-name").textContent = [session.user.first, session.user.last, session.user.middle]
    .filter(Boolean)
    .join(" ");
  $("profile-birth").textContent = "Дата рождения: " + session.user.birth;
  $("about").value = session.user.about;
  const profileUser = session.user;
  const avatars = session.avatars;
  function renderAvatar() {
    var target = $("current-avatar");
    target.replaceChildren();
    if (profileUser.avatar === "uploaded") {
      var image = document.createElement("img");
      image.src = "/api/avatar/" + encodeURIComponent(profileUser.id);
      image.alt = "";
      target.append(image);
    } else {
      var icon = document.createElement("span");
      icon.className = "avatar-sprite avatar-" + (avatars[profileUser.avatar] ? profileUser.avatar : "robot");
      target.append(icon);
    }
    document.querySelectorAll(".avatar-choice").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.avatar === profileUser.avatar));
    });
  }
  Object.keys(avatars).forEach(function (key) {
    var b = document.createElement("button"),
      icon = document.createElement("span"),
      name = document.createElement("span");
    b.type = "button";
    b.className = "avatar-choice";
    b.dataset.avatar = key;
    b.setAttribute("aria-pressed", "false");
    icon.className = "avatar-sprite avatar-" + key;
    icon.setAttribute("aria-hidden", "true");
    name.textContent = avatars[key];
    b.append(icon, name);
    b.addEventListener("click", async function () {
      b.disabled = true;
      $("avatar-status").textContent = "";
      try {
        await portal.post("/api/profile", { avatar: key, about: profileUser.about });
        profileUser.avatar = key;
        renderAvatar();
        window.dispatchEvent(new CustomEvent("robosite-avatar-updated", { detail: key }));
        $("avatar-dialog").close();
      } catch (error) {
        $("avatar-status").textContent = error.message;
      } finally {
        b.disabled = false;
      }
    });
    $("avatars").append(b);
  });
  $("avatar-open").addEventListener("click", function () {
    if (profileUser) $("avatar-dialog").showModal();
  });
  $("avatar-close").addEventListener("click", function () {
    $("avatar-dialog").close();
  });
  $("profile-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    try {
      await portal.post("/api/profile", { avatar: profileUser.avatar, about: $("about").value });
      profileUser.about = $("about").value;
      status(event.target, "Сохранено.");
    } catch (error) {
      status(event.target, error.message);
    }
  });
  renderAvatar();
  request("/api/my-results")
    .then(function (data) {
      $("my-tokens").textContent = "Заработано: " + data.tokens.earned + " токенов";
      var target = $("my-progress");
      target.replaceChildren();
      const intro = track(target, "start", "Без оценки");
      intro.innerHTML = '<p>Клавиатура, координаты и логика</p><p class="profile-muted">Можно проходить в любом порядке. Прогресс пока не сохраняется.</p><a href="/lessons/start/">Открыть задания →</a>';

      const sections = data.teacher_progress.sections;
      const marks = sections.flatMap(section => section.groups.flatMap(group => group.items || [group]));
      $("my-confirmed").textContent = "Зачтено преподавателем · " +
        marks.filter(item => item.checked).length + " из " + marks.length;
      renderProgress(target, sections);
      const guide = data.python_guide;
      if (guide) {
        const panel = document.getElementById("python-guide-link");
        const done = guide.seen === guide.total;
        panel.textContent = done ? "✓ Знакомство с Python пройдено" :
          "Знакомство с Python · " + guide.seen + " из " + guide.total;
        const link = document.createElement("a");
        link.href = "/lessons/python/?guide=" + (done ? "repeat" : "resume") + "#strings";
        link.textContent = done ? "Повторить" : guide.seen ? "Продолжить" : "Начать";
        panel.append(" · ", link);
        panel.hidden = false;
      }
      if (!data.typing_results.length) {
        const typing = track(target, "typing", "Нет результатов");
        typing.innerHTML = '<p class="profile-muted">Пока нет результатов. Пройди зачёт, чтобы попасть в рейтинг.</p><a href="/index.html">Открыть тренажёр →</a>';
      } else {
        const card = track(target, "typing", data.typing_results[0].cpm + " зн/мин");
        data.typing_results.slice(0, 3).forEach(function (item) {
          var row = document.createElement("div");
          row.className = "profile-progress-item";
          row.textContent =
            item.cpm +
            " зн/мин · " +
            (item.language === "ru" ? "русский" : "английский") +
            " · сложность " +
            item.difficulty +
            (item.visible ? "" : " · снят с рейтинга");
          card.append(row);
        });
      }
      var extra = $("my-extra");
      extra.replaceChildren();
      if (!data.extra_tokens.length) extra.textContent = "Дополнительных токенов пока нет.";
      data.extra_tokens.forEach(function (item) {
        var row = document.createElement("div");
        row.className = "profile-extra-row";
        var reason = document.createElement("span");
        reason.textContent = item.reason;
        row.append(reason, tokenBadge("+" + item.amount));
        extra.append(row);
      });
    })
    .catch(function () {
      $("my-tokens").textContent = "Не удалось загрузить результаты.";
      $("my-progress").textContent = "Не удалось загрузить прогресс.";
      $("my-extra").textContent = "Не удалось загрузить дополнительные токены.";
    });
}
