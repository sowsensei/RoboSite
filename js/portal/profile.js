import { portal, $, status, request, tokenBadge } from "./ui.js";
import { renderProgress, track } from "./progress.js?v=7";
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
  renderPortrait($("current-avatar"), profileUser, profileUser.avatar, profileUser.effect);
  $("profile-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    try {
      await portal.post("/api/profile", { about: $("about").value });
      profileUser.about = $("about").value;
      status(event.target, "Сохранено.");
    } catch (error) {
      status(event.target, error.message);
    }
  });

  request("/api/my-results")
    .then(function (data) {
      initCollection(session, data);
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

function renderPortrait(target, user, avatar, effect) {
  if (target.dataset.avatar === avatar && target.dataset.effect === effect) return;
  target.dataset.avatar = avatar;
  const uploaded = avatar === "uploaded";
  const icon = document.createElement(uploaded ? "img" : "span");
  if (uploaded) {
    icon.src = "/api/avatar/" + encodeURIComponent(user.id);
    icon.alt = "";
  } else icon.className = "avatar-sprite avatar-" + avatar;
  target.replaceChildren(icon);
  portal.decorateAvatar(target, effect);
}

function initCollection({ user, avatars }, { collections, effects, tokens }) {
  const earned = tokens.earned;
  const costs = Object.assign({}, ...Object.values(collections));
  const apply = $("apply-look");
  const dialog = $("avatar-dialog");
  let { avatar, effect } = user;
  const nameOf = (id, fx) => (avatars[id] || "Моё фото") + " · " + effects[fx][0];

  function choice(key, isEffect, select) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.key = key;
    const name = isEffect ? effects[key][0] : avatars[key];
    button.title = name;
    button.setAttribute("aria-label", name);
    const portrait = document.createElement("span");
    portrait.className = "choice-portrait";
    renderPortrait(portrait, user, isEffect ? avatar : key, isEffect ? key : "none");
    button.append(portrait);
    if (isEffect) button.append(name);
    button.onclick = () => select(key);
    return button;
  }

  function preview() {
    renderPortrait($("preview-avatar"), user, avatar, effect);
    $("look-name").textContent = nameOf(avatar, effect);
    const saved = avatar === user.avatar && effect === user.effect;
    apply.disabled = saved;
    $("avatar-status").textContent = saved ? "Так тебя видят в рейтинге" : "Нажми «Применить», чтобы сохранить";
    for (const button of $("avatars").children) {
      button.setAttribute("aria-pressed", String(button.dataset.key === avatar));
    }
    for (const button of $("effects").children) {
      button.setAttribute("aria-pressed", String(button.dataset.key === effect));
      renderPortrait(button.firstChild, user, avatar, button.dataset.key);
    }
  }

  for (const [key, level] of Object.entries(costs)) {
    if (level <= earned) $("avatars").append(choice(key, false, id => {
      avatar = id;
      preview();
    }));
  }
  for (const [key, [, level]] of Object.entries(effects)) {
    if (level <= earned) $("effects").append(choice(key, true, id => {
      effect = id;
      preview();
    }));
  }

  const levels = [...new Set([...Object.values(costs), ...Object.values(effects).map(([, level]) => level)])]
    .filter(level => level > earned).sort((a, b) => a - b);
  if ($("effects").childElementCount === 1) {
    $("first-effect").textContent = "До первых эффектов · " + earned + " / " + levels[0];
  }
  $("show-locked").hidden = !levels.length;
  $("all-open").hidden = !!levels.length;
  $("show-locked").onclick = () => {
    let trialAvatar = avatar, trialEffect = effect;
    const container = $("locked-bundles");
    container.replaceChildren();
    function tryOn() {
      renderPortrait($("locked-avatar"), user, trialAvatar, trialEffect);
      $("locked-name").textContent = nameOf(trialAvatar, trialEffect);
      for (const button of container.querySelectorAll(".locked-effects button")) {
        renderPortrait(button.firstChild, user, trialAvatar, button.dataset.key);
      }
    }
    for (const level of levels) {
      const group = Object.keys(collections).find(title => Object.values(collections[title]).includes(level));
      const heading = document.createElement("h3");
      heading.textContent = (group ? group + " и эффекты" : "Эффекты") + " · " + earned + " / " + level;
      const list = document.createElement("div");
      list.className = "portrait-list";
      const fx = document.createElement("div");
      fx.className = "portrait-list locked-effects";
      for (const [key, cost] of Object.entries(costs)) {
        if (cost === level) list.append(choice(key, false, id => { trialAvatar = id; tryOn(); }));
      }
      for (const [key, [, cost]] of Object.entries(effects)) {
        if (cost === level) fx.append(choice(key, true, id => { trialEffect = id; tryOn(); }));
      }
      container.append(heading, list, fx);
    }
    tryOn();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  $("avatar-close").onclick = () => dialog.close();
  $("avatar-open").disabled = false;
  $("avatar-open").onclick = () => $("collection-title").focus();
  $("wardrobe").hidden = false;
  preview();
  apply.onclick = async () => {
    const look = { avatar, effect };
    $("wardrobe").inert = true;
    try {
      await portal.post("/api/profile", look);
      Object.assign(user, look);
      renderPortrait($("current-avatar"), user, avatar, effect);
      window.dispatchEvent(new CustomEvent("robosite-avatar-updated", { detail: look }));
      preview();
      $("avatar-status").textContent = "Сохранено · Образ виден в рейтинге";
    } catch (error) {
      $("avatar-status").textContent = error.message;
    } finally {
      $("wardrobe").inert = false;
    }
  };
}
