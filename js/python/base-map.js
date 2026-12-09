import { buildPlans, deliveryTask, MAP_SIZE } from "./construction.js";

const SPRITES = "/assets/python/robbie-base/";
const OLD_HANGAR = { id: "warehouse", name: "Ангар", legacy: true };

export const variableTypes = {
  str: { label: "Строка", code: "str", icon: "cargo-text" },
  int: { label: "Целое число", code: "int", icon: "cargo-int" },
  float: { label: "Дробное число", code: "float", icon: "cargo-float" },
  True: { label: "Логический", code: "bool", icon: "cargo-bool" },
  False: { label: "Логический", code: "bool", icon: "cargo-bool" },
  NoneType: { label: "Пустое значение", code: "None" },
  list: { label: "Список", code: "list" },
  array: { label: "Массив", code: "array" },
  tuple: { label: "Кортеж", code: "tuple" },
  dict: { label: "Словарь", code: "dict" },
};

export function spriteURL(asset) {
  return `${SPRITES}${asset}.webp`;
}

function project(x, y) {
  return [500 + (x - y) * 42, 52 + (x + y) * 18];
}

function place(element, position) {
  const [x, y] = project(...position);
  element.style.left = `${x / 10}%`;
  element.style.top = `${100 * y / 470}%`;
  element.style.zIndex = String(Math.round(y));
}

function drawGround(ground) {
  function svg(tag, attributes) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    ground.append(node);
    return node;
  }
  function polygon(points, color, className = "") {
    svg("polygon", { points: points.map((point) => point.join(",")).join(" "), fill: color, class: className });
  }
  const west = project(0, MAP_SIZE);
  const south = project(MAP_SIZE, MAP_SIZE);
  const east = project(MAP_SIZE, 0);
  const edge = ([x, y]) => [x, y + 16];
  polygon([west, south, edge(south), edge(west)], "#b18755");
  polygon([south, east, edge(east), edge(south)], "#926c47");
  for (let x = 0; x < MAP_SIZE; x++) {
    for (let y = 0; y < MAP_SIZE; y++) {
      const path = x === 4 || y === 4;
      const moss = (x <= 1 && y >= 7) || (x >= 8 && y <= 1) || (x >= 8 && y >= 8);
      const palette = path ? ["#ddd6bd", "#e7dec4"]
        : moss ? ["#bad1a7", "#c5d7af"] : ["#e8c68b", "#efd39f"];
      polygon([project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)], palette[(x + y) % 2], "ground-tile");
    }
  }
}

export function createBaseMap(inspectSlot) {
  const byId = (id) => document.getElementById(id);
  const objects = byId("map-objects");
  const transfer = byId("material-transfer");
  const note = byId("base-note");
  const speech = byId("robot-speech");
  let built = [];
  let slotGroups = new Map();
  let storageName;
  let storageTrigger;
  let renderedStorage;
  let deliveryMode = false;
  let deliveryComplete = false;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function makeReading(title, variable, progress = 0) {
    const panel = document.createElement("span");
    panel.className = "object-reading";
    const caption = document.createElement("span");
    caption.textContent = title;
    const name = document.createElement("code");
    name.textContent = variable;
    const value = document.createElement("strong");
    panel.append(caption, name, value);
    const bricks = Array.from({ length: progress }, () => document.createElement("i"));
    if (bricks.length) {
      const strip = document.createElement("span");
      strip.className = "site-bricks";
      strip.setAttribute("aria-hidden", "true");
      strip.append(...bricks);
      panel.append(strip);
    }
    return { panel, value, bricks };
  }

  function flash(element) {
    if (!reducedMotion.matches) {
      element.animate([{ opacity: 0.48 }, { opacity: 1 }], { duration: 280, easing: "ease-out" });
    }
  }

  drawGround(byId("map-ground"));
  const warehouse = document.createElement("button");
  warehouse.className = "delivery-warehouse";
  warehouse.type = "button";
  warehouse.addEventListener("click", () => inspectSlot("materials_a"));
  const warehouseImage = new Image(256, 256);
  warehouseImage.alt = "";
  warehouseImage.src = spriteURL("warehouse");
  const stockReading = makeReading("Склад A", "materials_a");
  warehouse.append(warehouseImage, stockReading.panel);
  place(warehouse, deliveryTask.source.map((coordinate) => coordinate + 0.5));
  objects.append(warehouse);
  byId("delivery-goal").textContent = `Перенеси ${deliveryTask.goal} кирпичей со склада A на склад B для радиопоста.`;
  byId("delivery-batch").textContent = `До ${deliveryTask.capacity} кирпичей за раз.`;
  const siteReading = makeReading("Склад B", "materials_b", deliveryTask.goal);
  const destinationWarehouse = new Image(256, 256);
  destinationWarehouse.alt = "";
  destinationWarehouse.src = spriteURL("warehouse");
  destinationWarehouse.className = "destination-warehouse";

  const plots = [...buildPlans, OLD_HANGAR].map((plan) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "base-plot";
    button.dataset.building = plan.id;
    const image = new Image(256, 256);
    image.alt = "";
    image.src = plan.legacy ? "/assets/python/map-base.svg" : spriteURL(plan.id);
    const label = document.createElement("span");
    label.className = "plot-label";
    button.append(image, label);
    if (plan.id === deliveryTask.site.id) button.append(destinationWarehouse, siteReading.panel);
    objects.append(button);
    button.addEventListener("click", () => {
      if (deliveryMode && plan.id === deliveryTask.site.id) {
        inspectSlot("materials_b");
      } else {
        note.textContent = `${plan.name} построен${plan.id === "workshop" ? "а" : ""}.`;
      }
    });
    return { plan, button, image, label };
  });

  function marker(label, style) {
    speech.hidden = !label;
    speech.textContent = label;
    speech.dataset.kind = style;
  }

  function showBuildings(buildings) {
    built = buildings;
    siteReading.panel.hidden = !deliveryMode;
    destinationWarehouse.hidden = !deliveryMode;
    for (const { plan, button, image, label } of plots) {
      const currentTask = deliveryMode && plan.id === deliveryTask.site.id;
      const target = currentTask ? deliveryTask.site : built.find(({ id }) => id === plan.id);
      const finished = currentTask ? deliveryComplete : Boolean(target);
      const clashes = deliveryMode && !currentTask && target
        && (target.x === deliveryTask.site.x && target.y === deliveryTask.site.y
          || target.x === deliveryTask.source[0] && target.y === deliveryTask.source[1]);
      button.hidden = !target || Boolean(clashes);
      if (button.hidden) continue;
      place(button, [target.x + 0.5, target.y + 0.5]);
      button.classList.toggle("is-built", finished);
      button.classList.toggle("is-destination", currentTask);
      image.hidden = !finished;
      label.hidden = currentTask;
      label.textContent = plan.name;
      if (!currentTask) button.setAttribute("aria-label", `${plan.name}, постройка готова`);
    }
    const finished = built.filter(({ id }) => id !== OLD_HANGAR.id).length;
    byId("base-count").textContent = deliveryMode ? `Стройка ${deliveryTask.site.label}` : `${finished} из ${buildPlans.length} построек`;
  }

  function updateReading(reading, value, feedback) {
    const changed = reading.value.textContent !== value;
    reading.value.textContent = value;
    reading.panel.classList.toggle("is-changing", feedback && changed);
    if (feedback && changed) flash(reading.value);
  }

  function updateDeliveryBoard({ stock, delivered }, feedback = false) {
    updateReading(stockReading, stock === undefined ? "—" : String(stock), feedback);
    updateReading(siteReading, delivered === undefined ? "—" : `${delivered} из ${deliveryTask.goal}`, feedback);
    const site = plots.find(({ plan }) => plan.id === deliveryTask.site.id).button;
    if (deliveryMode) {
      warehouse.setAttribute("aria-label", `Склад A · ${stockReading.value.textContent} кирпичей · переменная materials_a`);
      site.setAttribute("aria-label", `Склад B · ${siteReading.value.textContent} кирпичей · переменная materials_b`);
    }
    for (const [index, brick] of siteReading.bricks.entries()) {
      brick.classList.toggle("is-filled", index < delivered);
    }
  }

  const sourcePoint = deliveryTask.source.map((coordinate) => coordinate + 0.5);
  const sitePoint = [deliveryTask.site.x + 0.5, deliveryTask.site.y + 0.5];
  const centerPoint = sourcePoint.map((coordinate, index) => (coordinate + sitePoint[index]) / 2);
  let transferAnimation;

  function showTransfer(action) {
    transferAnimation?.cancel();
    const pickup = action.kind === "pickup";
    const from = pickup ? sourcePoint : centerPoint;
    const to = pickup ? centerPoint : sitePoint;
    transfer.hidden = false;
    transfer.dataset.kind = pickup ? "pickup" : "arrival";
    transfer.querySelector("strong").textContent = `${pickup ? "−" : "+"}${action.amount}`;
    transfer.setAttribute("aria-label", pickup ? `Списано кирпичей: ${action.amount}` : `Зачислено кирпичей: ${action.amount}`);
    place(transfer, to);
    transfer.style.zIndex = "490";
    if (!reducedMotion.matches) {
      const [x, y] = project(...from);
      transferAnimation = transfer.animate([
        { left: `${x / 10}%`, top: `${100 * y / 470}%`, opacity: 0.55 },
        { left: transfer.style.left, top: transfer.style.top, opacity: 1 },
      ], { duration: 380, easing: "ease-out" });
    }
  }

  function renderStorage() {
    const storage = [...slotGroups.values()].find(({ names }) => names.includes(storageName));
    const panel = byId("storage-view");
    panel.hidden = !storage;
    if (!storage) {
      storageName = undefined;
      renderedStorage = undefined;
      return;
    }
    const { names, type, collection: { id, items, size, typecode } } = storage;
    panel.dataset.kind = type;
    byId("storage-title").textContent = `${type === "list" ? "Стеллаж" : "Кассетница"} · ${names.join(", ")}`;
    const kind = "fd".includes(typecode) ? "дробные числа" : "uw".includes(typecode) ? "символы" : "целые числа";
    byId("storage-rule").textContent = type === "list" ? "В списке могут лежать значения разных типов."
      : `В массиве один тип элементов · ${kind} (${typecode})`;
    const previousItems = renderedStorage?.id === id ? renderedStorage.items : undefined;
    byId("storage-items").replaceChildren(...items.map((value, index) => {
      const cell = document.createElement("li");
      const code = document.createElement("code");
      const label = document.createElement("span");
      code.textContent = value;
      label.textContent = String(index);
      cell.title = value;
      cell.append(label, code);
      if (previousItems && previousItems[index] !== value) cell.classList.add("is-changed");
      return cell;
    }));
    renderedStorage = { id, items };
    byId("storage-note").textContent = size === 0 ? "Пусто" : items.length < size ? `Первые ${items.length} из ${size} ячеек` : "";
    byId("storage-note").hidden = !byId("storage-note").textContent;
  }

  byId("close-storage").addEventListener("click", () => {
    storageName = undefined;
    renderStorage();
    storageTrigger?.focus();
    storageTrigger = undefined;
  });

  function showCollections(slots) {
    slotGroups = new Map();
    for (const { name, type, collection } of slots) {
      if (!collection) continue;
      const group = slotGroups.get(collection.id);
      if (group) group.names.push(name);
      else slotGroups.set(collection.id, { type, collection, names: [name] });
    }

    renderStorage();
  }

  return {
    say: marker,
    showCollections,
    openStorage(name) {
      storageName = name;
      storageTrigger = document.activeElement;
      renderStorage();
    },
    highlightMaterials(names) {
      stockReading.panel.classList.toggle("is-linked", names.includes("materials_a"));
      siteReading.panel.classList.toggle("is-linked", names.includes("materials_b"));
    },
    showDelivery(delivery, buildings) {
      updateDeliveryBoard(delivery, true);
      const { action, stock, delivered } = delivery;
      if (!action) return;
      showTransfer(action);
      if (action.kind === "pickup") {
        const message = `Склад A: −${action.amount}. Осталось ${stock} кирпичей.`;
        note.textContent = message;
        return message;
      }
      if (action.kind === "complete") {
        deliveryComplete = true;
        showBuildings(buildings);
        plots.find(({ plan }) => plan.id === deliveryTask.site.id).button.classList.add("is-new");
        const message = `Доставлено ${delivered} из ${deliveryTask.goal}. Радиопост построен!`;
        note.textContent = message;
        marker("Радиопост готов!", "success");
        return message;
      }
      const message = `Склад B: +${action.amount}. Теперь ${delivered} из ${deliveryTask.goal} кирпичей.`;
      note.textContent = message;
      return message;
    },
    reset(buildings, taskActive) {
      deliveryMode = taskActive;
      deliveryComplete = false;
      transferAnimation?.cancel();
      transfer.hidden = true;
      marker("", "");
      warehouse.hidden = !taskActive;
      byId("delivery-board").hidden = !taskActive;
      for (const { button } of plots) button.classList.remove("is-new");
      showBuildings(buildings);
      updateDeliveryBoard({});
      showCollections([]);
      note.textContent = taskActive ? "Нажми на склад, чтобы подсветить его переменную в коде."
        : "Здесь можно увидеть результат программы.";
    },
  };
}
