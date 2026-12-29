const nav = document.querySelector(".model-nav");
const pager = document.querySelector(".lesson-pager");
const number = (n) => String(n).padStart(2, "0");

function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

// The route is built after the API response, too late for native scroll restoration.
const courseId = nav.dataset.course || "solidcraft";
const routeKey = courseId + ":route-scroll";

function restoreRoute() {
  const active = nav.querySelector('[aria-current="page"]');
  if (!active || !active.getClientRects().length) return;
  try {
    nav.scrollTop = Number(sessionStorage.getItem(routeKey)) || 0;
  } catch {
    // The active lesson still needs to be visible when storage is disabled.
  }
  const top = active.getBoundingClientRect().top - nav.getBoundingClientRect().top;
  if (top < 0 || top + active.offsetHeight > nav.clientHeight) {
    nav.scrollTop += top - (nav.clientHeight - active.offsetHeight) / 2;
  }
}

function render(course) {
  const current = location.pathname.split("/").pop() || "index.html";
  const itemsFor = group => group.page ? [{
    page: group.page, title: group.title, skill: "От замысла до защиты",
    checked: group.items.every(item => item.checked),
  }] : group.orientation ? [group.orientation, ...group.items] : group.items;
  const lessons = course.groups.flatMap(itemsFor);
  const pages = lessons.filter((item) => item.page);
  const active = pages.findIndex((item) => item.page === current);
  if (active < 0) throw new Error("Урок отсутствует в каталоге");
  nav.querySelector("p").textContent =
    "Покажи работы преподавателю. За все работы раздела ты получишь награду.";
  if (courseId === "wordcraft") {
    const note = nav.querySelector("p");
    const total = course.groups.reduce((sum, group) => sum + group.reward.tokens, 0);
    if (course.student) {
      const earned = course.groups.reduce((sum, group) => sum + group.reward.credited, 0);
      note.textContent = "Зачтено " + lessons.filter(item => item.checked).length + " из " + lessons.length +
        " · Токены " + earned + " из " + total + ". Покажите работу преподавателю для зачёта.";
      const profile = node("a", "Мой профиль");
      profile.href = "/profile.html";
      note.append(" ", profile);
    } else {
      const login = node("a", "Войти как ученик");
      login.href = "/login.html?next=" + encodeURIComponent(location.pathname);
      note.replaceChildren("Все уроки открыты. ", login, ", чтобы видеть зачёты и получать токены за разделы.");
    }
  }
  const toggle = node("button", "Все уроки");
  toggle.className = "model-nav-toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  nav.classList.add("is-folded");
  nav.querySelector("h2").after(toggle);
  toggle.onclick = () => {
    const folded = nav.classList.toggle("is-folded");
    if (!folded) restoreRoute();
    toggle.setAttribute("aria-expanded", String(!folded));
    toggle.textContent = folded ? "Все уроки" : "Свернуть";
  };
  let order = 0;
  course.groups.forEach((group, index) => {
    const section = node("section");
    const title = node("h3");
    title.append(node("span", number(index + 1)), group.title);
    const done = group.items.filter((item) => item.checked).length;
    const earned = group.reward.credited;
    const status = node(
      "p",
      (course.student === false ? "Уроков " + group.items.length : (group.page ? "Этапов зачтено " : "Зачтено ") +
        done +
        " / " +
        group.items.length) +
        " · " +
        (earned ? "Награда получена" : "+" + group.reward.tokens + " 🪙"),
    );
    status.className = "model-progress";
    const list = node("ol");
    section.append(title, status, list);
    for (const item of itemsFor(group)) {
      const orientation = item === group.orientation;
      if (!group.page && !orientation) order++;
      const row = node("li");
      const link = node(item.page ? "a" : "div");
      if (item.page) link.href = course.path + item.page + "#lesson";
      else link.className = "upcoming";
      if (item.page === current) {
        link.href = "#lesson";
        link.setAttribute("aria-current", "page");
        const label = orientation && item.label ? item.label : group.title;
        document.querySelector(".lesson-label").textContent = group.page ? "Итоговая мастерская" : "Урок " + number(order) + " · " + label;
      }
      const text = node("span", item.title);
      text.append(node("small", (item.checked ? "✓ Зачтено · " : item.opened ? "Открывали · " : "") + (item.page ? item.skill : "Скоро")));
      if (item.checked) link.classList.add("is-credited");
      link.append(node("b", group.page ? "★" : orientation ? "00" : order), text);
      row.append(link);
      list.append(row);
    }
    nav.insertBefore(section, nav.querySelector(".resources-link"));
  });
  restoreRoute();
  window.addEventListener("pagehide", () => {
    if (nav.scrollHeight <= nav.clientHeight) return;
    try {
      sessionStorage.setItem(routeKey, String(nav.scrollTop));
    } catch {
      // Storage may be disabled in a private tab.
    }
  });
  for (const step of [-1, 1]) {
    const item = pages[active + step];
    if (!item) continue;
    const link = node("a", step < 0 ? "← " + item.title : item.title + " →");
    link.href = course.path + item.page + "#lesson";
    pager.append(link);
  }
}

try {
  const response = await fetch("/api/courses/" + courseId, { cache: "no-store" });
  if (!response.ok) throw new Error("Курс недоступен");
  render(await response.json());
} catch (error) {
  nav.querySelector("p").textContent = "Не удалось загрузить маршрут. Обнови страницу или войди снова.";
  console.error(error);
}
