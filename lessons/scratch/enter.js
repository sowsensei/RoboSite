import { teacher, api, editor, folder, session, pairTabs, labels, el } from "./workspace.js";
import { welcome } from "./welcome.js";

const link = document.getElementById("scratch-open");
const cards = [...document.querySelectorAll("[data-game]")];
function connect(game, target, project, fromCatalog) {
  const bind = (p) => {
    target.href = editor(p.id);
    target.textContent = "Мой проект ↗";
    pairTabs(game, fromCatalog ? "catalog" : "video", target);
  };
  if (project) bind(project);
  else {
    target.textContent = "Мой проект ↗";
    pairTabs(game, fromCatalog ? "catalog" : "video", target, async () => {
      bind(await api({ action: "create", lesson: game }, true));
    });
  }
}
async function refresh() {
  const { projects } = await api();
  if (cards.length) {
    for (const card of cards) {
      const game = card.dataset.game;
      const project = projects.find((p) => p.lesson === game);
      const actions = card.querySelector(".game-actions");
      const badge = actions.querySelector("small");
      badge.textContent = project ? labels[project.state] : "Не начато";
      badge.className = project?.state || "";
      connect(game, actions.querySelector(".play-game"), project, true);
    }
  } else {
    const game = link.dataset.lesson;
    connect(
      game,
      link,
      projects.find((p) => p.lesson === game),
      false,
    );
  }
}
if (session.role === "student") {
  if (cards.length) link.hidden = true;
  const players = document.querySelectorAll("video");
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) players.forEach(player => player.pause());
    else if (cards.length) refresh().catch(() => {});
  });
  await refresh();
  welcome(link.parentElement);
} else if (teacher) {
  document.getElementById("teacher-materials")?.removeAttribute("hidden");
  link.href = folder;
  link.textContent = "Работы Scratch →";
  for (const card of cards) {
    card.querySelector("small").hidden = true;
    card.querySelector(".play-game").remove();
  }
}
