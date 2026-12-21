import { $, api, el } from "./workspace.js";

export function editorTour(seen, readonly) {
  const help = el("button", "? Подсказки", $("bar"), { id: "tour-help", type: "button" });
  $("bar").insertBefore(help, $("game-history"));
  const tour = el("dialog", "", document.body, { id: "editor-tour" });
  tour.setAttribute("aria-labelledby", "tour-title");
  const ring = el("div", "", tour, { className: "tour-ring" });
  const card = el("div", "", tour, { className: "tour-card" });
  const top = el("div", "", card, { className: "tour-row" });
  const count = el("strong", "", top);
  const skip = el("button", "Пропустить", top, { onclick: () => tour.close() });
  const content = el("div", "", card);
  content.setAttribute("aria-live", "polite");
  const title = el("h2", "", content, { id: "tour-title" });
  const text = el("p", "", content);
  const controls = el("div", "", card, { className: "tour-row" });
  const back = el("button", "← Назад", controls, { onclick: () => show(index - 1) });
  const next = el("button", "Дальше →", controls, {
    onclick: () => (index + 1 === steps.length ? tour.close() : show(index + 1)),
  });
  const tips = [
    [
      "#lesson",
      "Открой урок",
      "Видео откроется в соседней вкладке. Ставь его на паузу и возвращайся сюда, чтобы повторять за учителем.",
    ],
    [
      "#video-overlay",
      "Смотри и собирай",
      "Хочешь видеть видео рядом с блоками? Нажми «Видео поверх». Окошко можно перетащить за верхнюю полоску.",
    ],
    [
      "#assignment",
      "Вспомни задание",
      "Здесь можно открыть условия своей игры в соседней вкладке. Вернись сюда, чтобы продолжить.",
    ],
    [
      '#gui [class*="controls_controls-container"]',
      "Проверь игру",
      "Зелёный флажок запускает игру. Красная кнопка останавливает её. Проверь, всё ли работает так, как ты задумал.",
    ],
    [
      "#save-game",
      "Перед выходом сохрани игру",
      "Изменения сохраняются автоматически. В конце занятия нажми «Сохранить» и дождись надписи «Сохранено» сверху.",
    ],
    [
      "#game-history",
      "Что-то пошло не так?",
      readonly
        ? "Здесь можно скачать прошлые версии игры."
        : "В «Истории» можно вернуть прошлую версию игры. Если сомневаешься, попроси учителя помочь.",
    ],
    [
      "#download-game",
      "Возьми игру с собой",
      "Эта кнопка скачает копию игры на компьютер. Чтобы продолжить на сайте, просто открой «Мой проект» у той же игры.",
    ],
    ["#teacher-note", "Прочитай совет учителя", "Здесь учитель оставил сообщение о твоей игре."],
    [
      "#submit-game",
      "Готово? Сдай работу",
      "Когда проверишь игру, нажми «Сдать работу». Учитель сможет её посмотреть. Для продолжения работы можно отозвать её с проверки.",
    ],
    [
      "#withdraw-game",
      "Игра у учителя",
      "Сейчас изменения не сохраняются. Чтобы снова редактировать игру, нажми «Отозвать работу». Потом сдай её ещё раз.",
    ],
    [
      "#tour-help",
      "Подсказки всегда здесь",
      "Нажми «Подсказки», если захочешь ещё раз посмотреть, где какая кнопка.",
    ],
  ];
  let steps, index;
  function place() {
    if (!tour.open) return;
    const rect = steps[index].target.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const left = Math.max(10, Math.min(center - card.offsetWidth / 2, innerWidth - card.offsetWidth - 10));
    const above = rect.bottom + card.offsetHeight + 30 > innerHeight && rect.top > card.offsetHeight + 30;
    Object.assign(ring.style, {
      left: rect.left - 4 + "px",
      top: rect.top - 4 + "px",
      width: rect.width + 8 + "px",
      height: rect.height + 8 + "px",
    });
    card.style.left = left + "px";
    card.style.top =
      (above
        ? rect.top - card.offsetHeight - 18
        : Math.min(rect.bottom + 18, innerHeight - card.offsetHeight - 8)) + "px";
  }
  function show(i) {
    index = i;
    count.textContent = "Шаг " + (i + 1) + " из " + steps.length;
    title.textContent = steps[i].heading;
    text.textContent = steps[i].body;
    back.disabled = i === 0;
    skip.hidden = i === steps.length - 1;
    next.textContent = i === steps.length - 1 ? "Понятно!" : "Дальше →";
    place();
    next.focus({ preventScroll: true });
  }
  const layout = new ResizeObserver(place);
  help.onclick = () => {
    steps = tips
      .map(([selector, heading, body]) => ({ target: document.querySelector(selector), heading, body }))
      .filter((step) => step.target?.getClientRects().length);
    tour.showModal();
    show(0);
    layout.observe($("bar"));
    layout.observe($("status"));
    layout.observe(card);
    window.addEventListener("resize", place);
  };
  tour.addEventListener("close", () => {
    layout.disconnect();
    window.removeEventListener("resize", place);
    if (!seen && !readonly) {
      api({ action: "editor-tour" }, true)
        .then(() => {
          seen = true;
        })
        .catch(() => {});
    }
    help.focus({ preventScroll: true });
  });
  if (!seen && !readonly) help.click();
}
