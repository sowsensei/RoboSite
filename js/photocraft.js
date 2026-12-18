const toolMap = document.querySelector(".tool-map");
const mapFrame = toolMap.querySelector(".map-frame");
const crop = toolMap.querySelector(".map-crop");

document.addEventListener("click", event => {
  const button = event.target.closest(".locate");
  if (!button) return;
  const { point, label, location, tool } = button.dataset;
  const [x, y, width] = point.split(",").map(Number);
  const panel = y < 32 ? "Верхнее меню" : x < 42 ? "Панель слева" : "Панель справа";
  const hasGroup = x === 20 && !["move", "zoom", "color"].includes(tool);
  const gradient = tool === "gradient" || tool === "bucket";
  toolMap.querySelector("h2").textContent = label;
  toolMap.querySelector(".map-path").textContent = panel + " · " + location.replace(/^(Слева|Справа),? /, "");
  toolMap.querySelector(".map-detail p").textContent = hasGroup
    ? "Щёлкни правой кнопкой мыши по выделенной группе. В списке выбери «" + label + "»."
    : y < 32 ? "Открой выделенное меню и пройди по пути над снимком."
    : "Найди выделенную кнопку в своём окне. Для работы со слоями сначала открой документ.";
  // Both captures are 2560 × 1032. Keep the detail view at native resolution.
  mapFrame.style.setProperty("--x", (100 * x / 2560) + "%");
  mapFrame.style.setProperty("--y", (100 * y / 1032) + "%");
  toolMap.showModal();
  const left = Math.max(0, Math.min(2560 - crop.clientWidth, x - crop.clientWidth / 2));
  const top = Math.max(0, Math.min(1032 - crop.clientHeight, y - crop.clientHeight / 2));
  crop.style.backgroundImage = 'url("assets/' + (gradient ? "panel-gradient" : "interface") + '.jpg")';
  crop.style.backgroundPosition = -left + "px " + -top + "px";
  crop.style.setProperty("--x", x - left + "px");
  crop.style.setProperty("--y", y - top + "px");
  crop.style.setProperty("--w", width + "px");
});
toolMap.addEventListener("click", event => {
  const rect = toolMap.getBoundingClientRect();
  if (event.target === toolMap && (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom)) toolMap.close();
});

const player = document.querySelector(".lesson-video video");
if (player) {
  const instructions = player.textTracks[0];
  if (instructions) {
    const text = document.querySelector(".video-instruction");
    const showInstruction = () => {
      // On a paused seek Chrome can keep the previous active cue at a chapter boundary.
      if (!instructions.cues || !player.readyState) return;
      const time = player.currentTime;
      const cue = Array.from(instructions.cues).find(c => c.startTime <= time && time < c.endTime);
      if (cue && text.textContent !== cue.text) text.textContent = cue.text;
    };
    instructions.mode = "hidden";
    instructions.addEventListener("cuechange", showInstruction);
    player.addEventListener("loadedmetadata", showInstruction);
    player.addEventListener("seeked", showInstruction);
    player.addEventListener("timeupdate", showInstruction);
  }
  const chapters = document.querySelector(".video-chapters");
  const buttons = [...chapters.querySelectorAll("button[data-time]")];
  let current;
  const highlightChapter = () => {
    const active = buttons.filter(button => Number(button.dataset.time) <= player.currentTime).pop();
    if (active === current) return;
    current?.removeAttribute("aria-current");
    active?.setAttribute("aria-current", "true");
    current = active;
  };
  for (const button of buttons) {
    button.addEventListener("click", () => {
      player.currentTime = Number(button.dataset.time);
      player.play().catch(() => player.focus());
    });
  }
  player.addEventListener("timeupdate", highlightChapter);
  player.addEventListener("seeked", highlightChapter);
  highlightChapter();
  chapters.hidden = false;
}

const lab = document.querySelector(".gradient-lab");
if (lab) {
  const stage = lab.querySelector(".gradient-stage");
  const inputs = Object.fromEntries([...lab.querySelectorAll("input")].map(input => [input.name, input]));
  function drawGradient() {
    const reverse = inputs.reverse.checked;
    const length = Number(inputs.length.value);
    if (inputs.middle) {
      const mid = Number(inputs.middle.value);
      const start = mid - length / 2;
      const end = mid + length / 2;
      const [a, b] = reverse ? ["white", "black"] : ["black", "white"];
      stage.style.setProperty("--mask", `linear-gradient(to right, ${a} ${start}%, ${b} ${end}%)`);
    } else {
      const colors = [inputs.start.value, inputs.end.value];
      if (reverse) colors.reverse();
      const type = inputs.radial.checked ? "radial-gradient(circle" : "linear-gradient(to bottom";
      stage.style.background = `${type}, ${colors[0]}, ${colors[1]} ${length}%)`;
    }
  }
  lab.addEventListener("input", drawGradient);
  drawGradient();
  lab.hidden = false;
}

const versions = document.querySelector(".versions");
if (versions) {
  const preview = document.querySelector(".comparison figure img");
  const title = document.querySelector(".lesson-intro h2").textContent;
  versions.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    for (const option of versions.children) {
      option.setAttribute("aria-pressed", String(option === button));
    }
    preview.src = button.dataset.src;
    preview.alt = title + " · " + button.textContent;
    const trigger = preview.closest(".screenshot-trigger");
    if (trigger) trigger.setAttribute("aria-label", "Увеличить снимок: " + preview.alt);
  });
}

const demo = document.querySelector(".layer-demo");
if (demo) {
  const rows = [...demo.querySelectorAll("label[data-layer]")];
  const tint = demo.querySelector("#color-toggle");
  const opacity = demo.querySelector("#strength");
  const order = demo.querySelector("#reorder");
  const stacks = demo.querySelectorAll(".stack");
  const status = demo.querySelector("[role=status]");
  let behind = false;

  function update() {
    const visible = rows.map(row => row.querySelector("input").checked);
    opacity.disabled = !tint.checked;
    demo.querySelector("output").value = opacity.value + "%";
    stacks[1].style.opacity = tint.checked ? opacity.value / 100 : 0;
    for (const stack of stacks) {
      for (const img of stack.children) {
        img.hidden = !visible[img.dataset.layer];
        img.style.zIndex = 6 - Number(img.dataset.layer);
      }
      if (behind) stack.querySelector('[data-layer="1"]').style.zIndex = 3;
    }
    if (behind) rows[2].after(rows[1]);
    else rows[2].before(rows[1]);
    order.textContent = behind ? "Поднять глаза над корпусом" : "Опустить глаза под корпус";
    status.textContent = !visible[1] ? "Слой с глазами выключен."
      : behind && visible[2] ? "Слой включён, но корпус закрывает глаза."
      : !visible[2] ? "Корпус скрыт. Глаза остались на отдельном слое."
      : "Глаза видны поверх корпуса.";
  }
  demo.addEventListener("input", update);
  order.onclick = () => { behind = !behind; update(); };
  demo.querySelector("#reset-demo").onclick = () => {
    behind = tint.checked = false;
    opacity.value = 100;
    for (const row of rows) row.querySelector("input").checked = true;
    update();
  };
  update();
  demo.hidden = false;
}

const search = document.querySelector(".tool-search input");
if (search) {
  const from = new URLSearchParams(location.search).get("from");
  const back = document.querySelector("#back");
  const link = [...back.children].find(item => item.dataset.key === from);
  if (link) {
    link.textContent = "← К уроку «" + link.textContent + "»";
    back.replaceChildren(link);
  }
  const entries = [...document.querySelectorAll(".tool-grid section")];
  const normalize = value => value.toLowerCase().replaceAll("ё", "е");
  search.addEventListener("input", () => {
    const query = normalize(search.value.trim());
    for (const entry of entries) entry.hidden = !normalize(entry.textContent).includes(query);
    document.querySelector(".tool-search + p").hidden = entries.some(entry => !entry.hidden);
  });
}
