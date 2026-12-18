const film = document.querySelector(".intro-film video");
const chapters = [...document.querySelectorAll(".film-chapters button")];

for (const button of chapters) {
  button.addEventListener("click", () => {
    film.currentTime = Number(button.dataset.start);
    film.scrollIntoView({ block: "nearest" });
    film.play().catch(() => film.focus());
  });
}

for (const link of document.querySelectorAll("a[data-film-chapter]")) {
  const chapter = chapters[Number(link.dataset.filmChapter) - 1];
  if (chapter) link.addEventListener("click", event => {
    event.preventDefault();
    chapter.click();
  });
}

function updateChapter() {
  const active = chapters.findLast(button => Number(button.dataset.start) <= film.currentTime);
  for (const button of chapters) {
    if (button === active) button.setAttribute("aria-current", "time");
    else button.removeAttribute("aria-current");
  }
}

film.addEventListener("timeupdate", updateChapter);
film.addEventListener("seeked", updateChapter);
updateChapter();
