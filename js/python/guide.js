export function createGuide({ steps, seen }) {
  const known = new Set(seen);
  const dialog = document.getElementById("basics-guide");
  const spot = dialog.querySelector(".guide-spot");
  const card = dialog.querySelector(".guide-card");
  const ok = document.getElementById("guide-ok");
  const open = document.getElementById("basics-guide-open");
  const error = document.getElementById("guide-error");
  let queue = [];
  let index = 0;
  let paused = false;
  let origin = 0;
  let generation = 0;

  function position() {
    if (!dialog.open) return;
    const rect = queue[index].element.getBoundingClientRect();
    const height = dialog.clientHeight;
    const width = dialog.clientWidth;
    const below = height - rect.bottom;
    const top = below >= card.offsetHeight + 20 || below > rect.top
      ? rect.bottom + 16 : rect.top - card.offsetHeight - 16;
    const left = (rect.left + rect.right - card.offsetWidth) / 2;
    card.style.top = Math.max(8, Math.min(top, height - card.offsetHeight - 8)) + "px";
    card.style.left = Math.max(8, Math.min(left, width - card.offsetWidth - 8)) + "px";
    Object.assign(spot.style, {
      left: rect.left - 5 + "px", top: rect.top - 5 + "px",
      width: rect.width + 10 + "px", height: rect.height + 10 + "px",
    });
  }

  function show() {
    const { element, title, text } = queue[index];
    document.getElementById("guide-title").textContent = title;
    document.getElementById("guide-body").textContent = text;
    document.getElementById("guide-count").textContent =
      "Знакомство с Python · " + (index + 1) + " из " + queue.length;
    ok.textContent = index + 1 === queue.length ? "ОК, понятно!" : "ОК →";
    error.textContent = "";
    ok.disabled = false;
    ok.focus({ preventScroll: true });
    const rect = element.getBoundingClientRect();
    const available = dialog.clientHeight - card.offsetHeight;
    window.scrollBy({ top: rect.top - Math.max(78, (available - rect.height) / 2), behavior: "instant" });
    position();
  }

  function close() {
    generation++;
    dialog.close();
    window.scrollTo({ top: origin, behavior: "instant" });
  }

  function start(replay = false) {
    if (dialog.open || (paused && !replay)) return;
    queue = [];
    for (const step of steps) {
      if (!replay && known.has(step.id)) continue;
      let element = document.getElementById("basics-" + step.target);
      if (step.target === "check" && element?.hidden) {
        element = document.querySelector(".basics-next:not([hidden])");
      }
      if (element?.getClientRects().length) queue.push({ ...step, element });
    }
    if (!queue.length) return;
    index = 0;
    origin = window.scrollY;
    dialog.showModal();
    show();
  }

  ok.onclick = async () => {
    const { id } = queue[index];
    const current = generation;
    ok.disabled = true;
    try {
      if (!known.has(id)) {
        await window.RoboPortal.post("/api/guide/seen", { step: id });
        known.add(id);
      }
    } catch {
      if (current !== generation) return;
      error.textContent = "Не удалось сохранить шаг. Попробуй ещё раз или нажми «Позже».";
      ok.disabled = false;
      position();
      return;
    }
    if (current !== generation) return;
    if (++index === queue.length) close();
    else show();
  };
  document.getElementById("guide-later").onclick = () => { paused = true; close(); };
  dialog.oncancel = event => {
    event.preventDefault();
    paused = true;
    close();
  };
  window.addEventListener("scroll", position, { passive: true });
  window.addEventListener("resize", position);
  new ResizeObserver(position).observe(card);
  open.hidden = false;
  open.onclick = () => start(true);
  return start;
}
