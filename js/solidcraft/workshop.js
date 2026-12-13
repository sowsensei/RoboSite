import { readMesh, renderer } from "./mesh.js";

function question(block) {
  const status = block.querySelector("[role=status]");
  const choices = block.querySelectorAll("button");
  for (const button of choices) {
    button.addEventListener("click", () => {
      const correct = button.dataset.correct === "true";
      for (const option of choices) option.classList.remove("correct", "retry");
      button.classList.add(correct ? "correct" : "retry");
      status.hidden = false;
      status.textContent = button.dataset.feedback;
      status.className = correct ? "correct" : "retry";
    });
  }
}

function review(block) {
  const inputs = [...block.querySelectorAll("input")];
  const status = block.querySelector("[role=status]");
  block.addEventListener("change", () => {
    const done = inputs.filter((input) => input.checked).length;
    status.textContent =
      done === inputs.length
        ? block.dataset.message
        : "Проверено " + done + " из " + inputs.length + ". Зачёт ставит преподаватель.";
    block.classList.toggle("ready", done === inputs.length);
  });
}

async function viewer(root) {
  const canvas = root.querySelector("canvas");
  const caption = root.querySelector(".part-caption");
  const mainCaption = caption.textContent;
  const reference = document.querySelector(".part-reference");
  const model = await readMesh(root.dataset.mesh);
  model.relief = Number(root.dataset.relief || 0);
  const draw = renderer(canvas);
  let current = model;
  const alternatives = {
    compare: {
      button: root.querySelector('[data-view="compare"]'),
      url: root.dataset.compare,
      caption: root.dataset.altCaption || "Исходная деталь",
      label: root.dataset.showAlt || "До обработки",
      reset: root.dataset.showMain || "После обработки",
    },
    spread: {
      button: root.querySelector('[data-view="spread"]'),
      caption: "Детали по отдельности",
      label: "Раздвинуть детали",
      reset: "Собрать",
    },
  };
  const startYaw = (Number(root.dataset.yaw || 32) * Math.PI) / 180;
  const startElevation = root.dataset.elevation ? Number(root.dataset.elevation) * Math.PI / 180 : 0.59;
  let yaw = startYaw,
    elevation = startElevation,
    zoom = 1,
    panX = 0,
    panY = 0;
  let pending = false;
  function paint() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw(current, yaw, elevation, zoom, panX, panY);
    });
  }
  function resize() {
    const ratio = Math.min(2, Math.max(1.35, window.devicePixelRatio || 1), 1200 / canvas.clientWidth);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    paint();
  }
  function rotate(dx, dy) {
    yaw -= dx * 0.012;
    elevation = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, elevation + dy * 0.012));
    paint();
  }
  function changeScale(factor) {
    zoom = Math.min(4, Math.max(0.65, zoom * factor));
    if (zoom <= 1) panX = panY = 0;
    paint();
  }
  let drag;
  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = {
      x: event.clientX,
      y: event.clientY,
      pan: event.shiftKey || root.querySelector("[data-view=pan]").getAttribute("aria-pressed") === "true",
    };
  });
  canvas.addEventListener("lostpointercapture", () => {
    drag = null;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.pan) return rotate(dx, dy);
    panX = Math.max(-1, Math.min(1, panX + dx / canvas.clientWidth));
    panY = Math.max(-1, Math.min(1, panY + dy / canvas.clientHeight));
    paint();
  });
  canvas.addEventListener("keydown", (event) => {
    const delta = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[
      event.key
    ];
    if (delta) rotate(...delta);
    else if (["+", "=", "-"].includes(event.key)) changeScale(event.key === "-" ? 0.8 : 1.25);
    else return;
    event.preventDefault();
  });
  root.addEventListener("click", async (event) => {
    const control = event.target.closest("[data-view]");
    if (!control) return;
    const view = control.dataset.view;
    if (view === "in" || view === "out") return changeScale(view === "in" ? 1.25 : 0.8);
    if (view === "pan") {
      control.setAttribute("aria-pressed", String(control.getAttribute("aria-pressed") !== "true"));
      return;
    }
    if (view === "compare" || view === "spread") {
      const choice = alternatives[view];
      const options = Object.values(alternatives).filter(o => o.button);
      for (const option of options) option.button.disabled = true;
      try {
        choice.mesh ??= await readMesh(choice.url || control.dataset.src);
        current = current === choice.mesh ? model : choice.mesh;
        for (const option of options) {
          const active = current === option.mesh;
          option.button.setAttribute("aria-pressed", String(active));
          option.button.textContent = active ? option.reset : option.label;
        }
        caption.textContent = current === model ? mainCaption : choice.caption;
        zoom = 1;
        panX = panY = 0;
      } catch {
        control.textContent = "Повторить загрузку";
      } finally {
        for (const option of options) option.button.disabled = false;
      }
    } else {
      yaw = view === "home" ? startYaw : view === "side" ? Math.PI / 2 : 0;
      elevation = { top: Math.PI / 2, bottom: -Math.PI / 2, side: 0, home: startElevation }[view];
      zoom = 1;
      panX = panY = 0;
      root.querySelector("[data-view=pan]").setAttribute("aria-pressed", "false");
    }
    paint();
  });
  root.hidden = false;
  resize();
  new ResizeObserver(resize).observe(canvas);
  reference.open = false;
}

document.querySelectorAll(".workshop-question").forEach(question);
const checklist = document.querySelector(".workshop-review");
if (checklist) review(checklist);
const root = document.querySelector(".part-view");
if (root) viewer(root).catch((error) => {
  root.hidden = true;
  document.querySelector(".part-reference").open = true;
  console.warn(error);
});
