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
  const uploaded = avatar === "uploaded";
  const icon = document.createElement(uploaded ? "img" : "span");
  if (uploaded) {
    icon.src = "/api/avatar/" + encodeURIComponent(user.id);
    icon.alt = "";
  } else icon.className = "avatar-sprite avatar-" + avatar;
  target.dataset.effect = effect;
  target.replaceChildren(icon);
}

function initCollection({ user, avatars }, { collections, effects, tokens }) {
  const earned = tokens.earned;
  const costs = Object.assign({}, ...Object.values(collections));
  const tabs = $("collection-tabs");
  const apply = $("apply-look");
  const dialog = $("avatar-dialog");
  const effectTab = "Эффекты";
  let avatar, effect, tab;

  function preview() {
    renderPortrait($("preview-avatar"), user, avatar, effect);
    const needed = Math.max(costs[avatar] || 0, effects[effect][1]);
    $("look-name").textContent = (avatars[avatar] || "Моё фото") + " · " + effects[effect][0];
    $("look-progress").setAttribute("aria-label", "Токены для открытия образа");
    $("look-info").textContent = earned < needed
      ? "Токены: " + earned + " / " + needed + " · Осталось " + (needed - earned)
      : "Доступно · Токенов: " + earned;
    $("look-progress").hidden = earned >= needed;
    $("look-progress").max = needed || 1;
    $("look-progress").value = earned;
    apply.disabled = earned < needed || (avatar === user.avatar && effect === user.effect);
    $("avatar-status").textContent = "";
    for (const button of $("avatars").querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.key === (tab === effectTab ? effect : avatar)));
    }
  }

  function showTab(title) {
    tab = title;
    const isEffect = tab === effectTab;
    for (const button of tabs.children) button.setAttribute("aria-pressed", String(button.textContent === tab));
    const grid = $("avatars");
    grid.classList.toggle("themed", !isEffect && Object.keys(collections[tab]).length === 6);
    grid.replaceChildren();
    if (!isEffect && title !== "Базовые") {
      const threshold = Object.values(collections[title])[0];
      const extras = Object.values(effects).filter(([, level]) => level === threshold);
      const note = document.createElement("strong");
      note.className = "bundle-info";
      const progress = earned >= threshold ? "Комплект открыт" : "🔒 Комплект · " + earned + " / " + threshold;
      note.textContent = progress + " · Все аватары и эффекты «" + extras.map(([name]) => name).join("» и «") + "»";
      grid.append(note);
    }
    for (const key of Object.keys(isEffect ? effects : collections[tab])) {
      const [name, cost] = isEffect ? effects[key] : [avatars[key], costs[key]];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "avatar-choice";
      button.dataset.key = key;
      const portrait = document.createElement("span");
      portrait.className = "choice-portrait";
      renderPortrait(portrait, user, isEffect ? avatar : key, isEffect ? key : "none");
      button.append(portrait, name);
      if (isEffect) {
        const label = document.createElement("small");
        label.textContent = cost > earned ? "🔒 " + earned + " / " + cost : "Открыто";
        button.append(label);
      }
      button.onclick = () => {
        if (isEffect) effect = key;
        else avatar = key;
        preview();
      };
      grid.append(button);
    }
    preview();
  }

  for (const title of [...Object.keys(collections), effectTab]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title;
    button.onclick = () => showTab(title);
    tabs.append(button);
  }
  $("avatar-open").disabled = false;
  $("avatar-open").onclick = () => {
    ({ avatar, effect } = user);
    showTab(Object.keys(collections).find(title => avatar in collections[title]) || "Базовые");
    dialog.showModal();
  };
  $("avatar-close").onclick = () => dialog.close();
  apply.onclick = async () => {
    const look = { avatar, effect };
    dialog.inert = true;
    try {
      await portal.post("/api/profile", look);
      Object.assign(user, look);
      renderPortrait($("current-avatar"), user, avatar, effect);
      window.dispatchEvent(new CustomEvent("robosite-avatar-updated", { detail: look }));
      dialog.close();
    } catch (error) {
      $("avatar-status").textContent = error.message;
    } finally {
      dialog.inert = false;
    }
  };
}
