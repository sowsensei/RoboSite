const nav = document.querySelector(".model-nav");
const pager = document.querySelector(".lesson-pager");
const number = (n) => String(n).padStart(2, "0");

function node(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function render(course) {
  const current = location.pathname.split("/").pop() || "index.html";
  const lessons = course.groups.flatMap((group) => group.items);
  const pages = lessons.filter((item) => item.page);
  const active = pages.findIndex((item) => item.page === current);
  if (active < 0) throw new Error("Урок отсутствует в каталоге");
  nav.querySelector("p").textContent =
    "Покажи работы преподавателю. За все работы раздела ты получишь награду.";
  const toggle = node("button", "Все уроки");
  toggle.className = "model-nav-toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  nav.classList.add("is-folded");
  nav.querySelector("h2").after(toggle);
  toggle.onclick = () => {
    const folded = nav.classList.toggle("is-folded");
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
      "Зачтено " +
        done +
        " / " +
        group.items.length +
        " · " +
        (earned ? "Награда получена" : "+" + group.reward.tokens + " 🪙"),
    );
    status.className = "model-progress";
    const list = node("ol");
    section.append(title, status, list);
    for (const item of group.items) {
      order++;
      const row = node("li");
      const link = node(item.page ? "a" : "div");
      if (item.page) link.href = course.path + item.page;
      else link.className = "upcoming";
      if (item.page === current) {
        link.href = "#lesson";
        link.setAttribute("aria-current", "page");
        document.querySelector(".lesson-label").textContent = "Урок " + number(order) + " · " + group.title;
      }
      const text = node("span", item.title);
      text.append(node("small", (item.checked ? "✓ Зачтено · " : "") + (item.page ? item.skill : "Скоро")));
      if (item.checked) link.classList.add("is-credited");
      link.append(node("b", order), text);
      row.append(link);
      list.append(row);
    }
    nav.insertBefore(section, nav.querySelector(".resources-link"));
  });
  for (const step of [-1, 1]) {
    const item = pages[active + step];
    if (!item) continue;
    const link = node("a", step < 0 ? "← " + item.title : item.title + " →");
    link.href = course.path + item.page;
    pager.append(link);
  }
}

try {
  const response = await fetch("/api/courses/solidcraft", { cache: "no-store" });
  if (!response.ok) throw new Error("Курс недоступен");
  render(await response.json());
} catch (error) {
  nav.querySelector("p").textContent = "Не удалось загрузить маршрут. Обнови страницу или войди снова.";
  console.error(error);
}
