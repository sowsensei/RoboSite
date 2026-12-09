export const MAP_SIZE = 10;

export const buildPlans = [
  { id: "radio", name: "Радиопост" },
  { id: "workshop", name: "Мастерская" },
  { id: "hub", name: "Штаб" },
];
const knownBuildings = new Set([...buildPlans.map(({ id }) => id), "warehouse"]);

export const deliveryTask = {
  stock: 16,
  capacity: 2,
  goal: 6,
  source: [2, 7],
  site: { id: "radio", x: 7, y: 3, label: "А2", name: "Радиопост" },
};

export const legacyDeliveryNames = new Map([
  ["склад", "materials_a"],
  ["стройка", "materials_b"],
  ["груз", "load"],
  ["stock", "materials_a"],
  ["delivered", "materials_b"],
]);

export function readBuildings(value) {
  const buildings = [];
  if (!Array.isArray(value)) return buildings;
  for (const { id, x, y } of value.filter((item) => item && typeof item === "object")) {
    if (!knownBuildings.has(id)) continue;
    if (![x, y].every((coordinate) => Number.isInteger(coordinate) && coordinate >= 0 && coordinate < MAP_SIZE)) continue;
    if (buildings.some((site) => site.id === id || (site.x === x && site.y === y))) continue;
    buildings.push({ id, x, y });
  }
  return buildings;
}

const initialValues = new Map([
  ["materials_a", deliveryTask.stock],
  ["materials_b", 0],
  ["load", deliveryTask.capacity],
]);

export function withDelivery(trace) {
  const steps = [];
  const previous = new Map();
  let carried = 0;
  for (const step of trace.steps) {
    const values = new Map();
    let problem;
    for (const { name, type, value } of step.slots) {
      if (!initialValues.has(name)) continue;
      const number = Number(value);
      if (type !== "int" || !Number.isSafeInteger(number) || number < 0) {
        problem = `В переменной «${name}» должно быть целое число от нуля.`;
        break;
      }
      if (name === "load" && number !== deliveryTask.capacity) {
        problem = `В load задано число кирпичей за один перенос. В этом задании оно равно ${deliveryTask.capacity}.`;
        break;
      }
      if (!previous.has(name) && number !== initialValues.get(name)) {
        problem = `По условиям задания начальное значение «${name}» равно ${initialValues.get(name)}.`;
        break;
      }
      values.set(name, number);
    }

    const stock = values.get("materials_a");
    const delivered = values.get("materials_b");
    const pickedUp = previous.has("materials_a") ? previous.get("materials_a") - stock : 0;
    const unloaded = previous.has("materials_b") ? delivered - previous.get("materials_b") : 0;
    let action;
    if (!problem) {
      if ([...previous.keys()].some((name) => !values.has(name))) {
        problem = "Сохрани переменные materials_a, materials_b и load до конца переноса.";
      } else if (pickedUp || unloaded) {
        if (previous.size !== initialValues.size) {
          problem = "Сначала запиши начальные значения materials_a, materials_b и load.";
        } else if (pickedUp && unloaded) {
          problem = "Запиши списание со склада A и зачисление на склад B на разных строках.";
        } else if (pickedUp) {
          if (pickedUp < 0) problem = "Запас на складе A уменьшается при списании.";
          else if (carried) problem = "Сначала зачисли на склад B кирпичи, которые уже списал.";
          else if (pickedUp > deliveryTask.capacity) problem = `За один раз можно перенести до ${deliveryTask.capacity} кирпичей.`;
          else if (delivered + pickedUp > deliveryTask.goal) problem = `На склад B нужно перенести ровно ${deliveryTask.goal} кирпичей.`;
          else {
            carried = pickedUp;
            action = { kind: "pickup", amount: carried };
          }
        } else if (!carried || unloaded !== carried) {
          problem = carried ? `Добавь на склад B ровно столько, сколько списал со склада A. Сейчас в переносе ${carried}.`
            : "Сначала вычти кирпичи из materials_a, затем прибавь их к materials_b.";
        } else {
          carried = 0;
          action = { kind: delivered === deliveryTask.goal ? "complete" : "drop", amount: unloaded };
        }
      }
    }
    if (problem) {
      return { ...trace, steps, error: { type: "DeliveryError", line: step.line, message: problem }, feedback: null };
    }
    for (const [name, value] of values) previous.set(name, value);
    steps.push({ ...step, delivery: { stock, delivered, carried, action } });
  }
  const delivered = previous.get("materials_b") ?? 0;
  const feedback = carried ? "Добавь строку, которая прибавит списанные кирпичи к materials_b."
    : previous.size < initialValues.size ? "Начни с переменных materials_a, materials_b и load."
    : delivered < deliveryTask.goal ? `На складе B ${delivered} из ${deliveryTask.goal} кирпичей. Допиши недостающие переносы.` : null;
  return { ...trace, steps, feedback };
}
