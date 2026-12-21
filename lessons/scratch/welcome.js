import { api, session, el } from "./workspace.js";

export function welcome(parent) {
  if (session.role !== "student") return;
  const dialog = el("dialog", "", document.body, { className: "scratch-welcome" });
  dialog.setAttribute("aria-labelledby", "scratch-hello");
  el("img", "", dialog, { src: "/assets/img/course-icon-scratch.webp", alt: "" });
  el("h2", "Привет, " + session.user.first + "!", dialog, { id: "scratch-hello" });
  el("p", "У каждой игры есть своё место. Вот как начать.", dialog);
  const steps = el("ol", "", dialog);
  for (const [title, description] of [
    ["Видеоурок", "Смотри и ставь на паузу. В соседней вкладке можно сразу повторять за учителем."],
    [
      "Мой проект",
      "Собирай игру из блоков. Она сохраняется сама. В следующий раз нажми «Мой проект» у той же игры.",
    ],
    ["Сдать работу", "Когда всё заработает, нажми эту кнопку вверху редактора. Учитель увидит твою игру."],
  ]) {
    const item = el("li", "", steps);
    el("strong", title, item);
    el("div", description, item);
  }
  const help = el("button", "Как начать?", parent, { type: "button", className: "scratch-help" });
  help.onclick = () => dialog.showModal();
  el("button", "Понятно!", dialog, { type: "button", onclick: () => dialog.close() });
  if (!session.scratch_welcome_seen) {
    dialog.addEventListener("close", () => api({ action: "welcome" }, true).catch(() => {}), { once: true });
    dialog.showModal();
  }
}
