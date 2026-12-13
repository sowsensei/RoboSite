// A fixed drawing scale makes changes visible even when the 3D viewer fits each mesh.
const panel = document.querySelector("[data-tray]");
const inputs = [...panel.querySelectorAll('input[type="range"]')];
const format = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

function rectangle(node, x, y, width, height) {
  for (const [key, value] of Object.entries({ x, y, width, height })) {
    node.setAttribute(key, value);
  }
}

function updateTray() {
  const [length, width, height, wall] = inputs.map((input) => {
    input.nextElementSibling.textContent = input.value + " мм";
    return input.valueAsNumber;
  });
  const cell = (length - 4 * wall) / 3;
  const pitch = cell + wall;
  const inner = width - 2 * wall;
  const depth = height - wall;
  const left = (120 - length) / 2;
  for (const view of panel.querySelectorAll("svg")) {
    const top = view.dataset.viewType === "plan";
    const y = top ? (60 - width) / 2 : 32 - height;
    rectangle(view.firstElementChild, left, y, length, top ? width : height);
    view.querySelectorAll("g rect").forEach((opening, index) => {
      rectangle(opening, left + wall + index * pitch, top ? y + wall : y, cell, top ? inner : depth);
    });
  }
  panel.querySelector("output").textContent =
    "Один отсек (Cell × Inner × Depth) — " + [cell, inner, depth].map(format.format).join(" × ") +
    " мм. Шаг центров (Pitch) — " + format.format(pitch) + " мм.";
}

panel.addEventListener("input", updateTray);
panel.querySelector("button").addEventListener("click", () => {
  for (const input of inputs) input.value = input.defaultValue;
  updateTray();
});
updateTray();
panel.hidden = false;
