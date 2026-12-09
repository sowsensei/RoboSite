import { createBaseMap, spriteURL, variableTypes } from "./base-map.js";
import { renameVariables } from "./assignments.js";
import { deliveryTask, legacyDeliveryNames, readBuildings, withDelivery } from "./construction.js";
import { createEditor } from "./editor.js";
import { courseModules, lessonSteps, quiz } from "./lesson-data.js";
import { explainPythonError, runPython } from "./runtime.js";

const STORAGE_KEY = "robosite.python-course.v1";
const $ = (id) => document.getElementById(id);
const browserLessons = courseModules.filter((module) => !module.vsCode).reduce((sum, module) => sum + module.lessons, 0);
const practiceSteps = ["hello", "variables", "debug", "storage"];
const HOTBAR_SIZE = 6;
const defaultState = {
  step: "hello", drafts: {}, answers: [], practice: [], buildings: [],
  deliveryPassed: false, missionPassed: false, quizPassed: false,
};
function readState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const parsed = JSON.parse(saved);
    if (!parsed) return { ...defaultState };
    const drafts = Object.fromEntries([...lessonSteps.map(({ id }) => id), "build", "delivery-ru", "delivery-before-materials"]
      .filter((id) => typeof parsed.drafts?.[id] === "string")
      .map((id) => [id, parsed.drafts[id]]));
    if (drafts.delivery && !Object.hasOwn(drafts, "delivery-before-materials")) {
      const translated = renameVariables(drafts.delivery, legacyDeliveryNames);
      if (translated !== drafts.delivery) {
        drafts["delivery-before-materials"] = drafts.delivery;
        drafts.delivery = translated;
      }
    }
    return {
      step: parsed.step === "build" ? "delivery" : parsed.step,
      drafts,
      answers: Array.isArray(parsed.answers) ? parsed.answers : [],
      practice: practiceSteps.filter((id) => Array.isArray(parsed.practice) && parsed.practice.includes(id)),
      buildings: readBuildings(parsed.buildings),
      deliveryPassed: parsed.deliveryPassed === true,
      missionPassed: parsed.missionPassed === true,
      quizPassed: parsed.quizPassed === true,
    };
  } catch {
    return { ...defaultState };
  }
}

const state = readState();
let activeStep = lessonSteps.find((step) => step.id === state.step) ?? lessonSteps[0];
let run;
let animation;
let trace;
let timelinePosition = 0;
let executionLine;
let errorLine;
let link = {};
let visibleSlots = [];
let slotButtons = new Map();
let plannedAssignments = new Map();
let seenSlots = new Set();
let slotTransition;
let selectedSlotName;
let checkedAnswers = false;

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    $("save-status").textContent = "Сохраняется в этом браузере";
  } catch {
    $("save-status").textContent = "Браузер не разрешил сохранить прогресс";
  }
}

function lessonPassed() {
  return state.missionPassed && state.quizPassed;
}

function stepPassed(id) {
  if (id === "passport") return state.missionPassed;
  if (id === "delivery") return state.deliveryPassed;
  if (id === "quiz") return state.quizPassed;
  return state.practice.includes(id);
}

function updateProgress() {
  const count = Number(lessonPassed());
  $("course-count").textContent = `${count} из ${browserLessons} уроков`;
  $("course-progress").max = browserLessons;
  $("course-progress").value = count;
  $("outline-lesson-status").textContent = count ? "✓ Пройден" : "Открыт";
  for (const [index, button] of Array.from($("lesson-steps").children).entries()) {
    const passed = stepPassed(button.dataset.step);
    button.dataset.completed = String(passed);
    button.querySelector(".step-number").textContent = passed ? "✓" : String(index + 1);
    button.setAttribute("aria-label", `Шаг ${index + 1}. ${lessonSteps[index].label}${passed ? ". Пройден" : ""}`);
  }
}

function renderOutline() {
  $("course-modules").replaceChildren(...courseModules.map((module, index) => {
    const row = element("li", null, "module-row");
    const info = element("div");
    const lessons = `${module.lessons} урока`;
    info.append(
      element("span", module.title, "module-title"),
      element("small", `${module.topic} · ${lessons}${module.vsCode ? " в VS Code" : ""}`),
    );
    if (index === 0) {
      const list = element("ul", null, "module-lessons");
      const available = element("li");
      const lessonLink = element("a", "Робот здоровается");
      lessonLink.href = "#lesson";
      const status = element("small");
      status.id = "outline-lesson-status";
      available.append(lessonLink, status);
      list.append(available, element("li", "Урок 2 · Готовится"));
      info.append(list);
    }
    row.append(element("span", String(index + 1).padStart(2, "0"), "module-number"), info);
    return row;
  }));
}

function renderStepButtons() {
  lessonSteps.forEach((step, index) => {
    const button = element("button");
    button.type = "button";
    button.dataset.step = step.id;
    const number = element("span", String(index + 1), "step-number");
    number.setAttribute("aria-hidden", "true");
    button.append(number, step.label);
    button.addEventListener("click", () => selectStep(step, true));
    $("lesson-steps").append(button);
  });
}

function renderQuiz() {
  quiz.forEach((question, index) => {
    const field = element("fieldset");
    const title = element("legend");
    title.innerHTML = `${index + 1}. ${question.prompt}`;
    field.append(title);
    question.options.forEach((option, value) => {
      const label = element("label", null, "quiz-option");
      const input = element("input");
      input.type = "radio";
      input.name = `question-${index}`;
      input.value = String(value);
      input.checked = state.answers[index] === value;
      input.addEventListener("change", () => {
        state.answers[index] = value;
        save();
        if (checkedAnswers) {
          checkedAnswers = false;
          $("quiz-result").textContent = "";
          for (const feedback of $("quiz-questions").querySelectorAll(".quiz-feedback")) feedback.textContent = "";
        }
      });
      label.append(input, element("code", option));
      field.append(label);
    });
    const feedback = element("p", null, "quiz-feedback");
    feedback.id = `question-feedback-${index}`;
    field.append(feedback);
    $("quiz-questions").append(field);
  });
}

function updateQuizResult() {
  if (state.quizPassed) {
    $("quiz-result").textContent = state.missionPassed
      ? "Урок пройден!"
      : "Ответы засчитаны. Осталось проверить визитку на шаге «Миссия».";
  }
}

function checkQuiz(event) {
  event.preventDefault();
  checkedAnswers = true;
  let score = 0;
  quiz.forEach((question, index) => {
    const answer = state.answers[index];
    const correct = answer === question.answer;
    score += Number(correct);
    const feedback = $(`question-feedback-${index}`);
    feedback.dataset.correct = String(correct);
    feedback.textContent = correct ? `Верно. ${question.explanation}`
      : answer == null ? "Выбери один ответ." : `Попробуй ещё раз. ${question.explanation}`;
  });
  if (score === quiz.length) {
    state.quizPassed = true;
    save();
    updateProgress();
    updateQuizResult();
  } else {
    $("quiz-result").textContent = `Верно ${score} из ${quiz.length}. Проверь ответы и попробуй снова.`;
  }
}

function selectStep(step, focus = false) {
  stopActivity();
  activeStep = step;
  state.step = step.id;
  save();
  for (const button of $("lesson-steps").children) {
    if (button.dataset.step === step.id) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  $("step-title").textContent = step.title;
  $("step-instructions").replaceChildren(...step.instructions.map((text) => {
    const paragraph = element("p");
    paragraph.innerHTML = text;
    return paragraph;
  }));
  const hint = $("lesson-hint");
  hint.hidden = !step.hint;
  hint.open = false;
  hint.querySelector("p").innerHTML = step.hint ?? "";
  const isQuiz = step.id === "quiz";
  $("program-inventory").hidden = step.id === "delivery";
  $("editor-card").hidden = isQuiz;
  $("lesson-quiz").hidden = !isQuiz;
  $("lab-actions").hidden = isQuiz;
  $("map-status").hidden = isQuiz;
  $("execution-log").hidden = isQuiz;
  $("run-code").lastChild.textContent = step.id === "passport" ? " Проверить код" : " Запустить";
  const index = lessonSteps.indexOf(step);
  $("previous-step").disabled = index === 0;
  $("next-step").disabled = index === lessonSteps.length - 1;
  if (!isQuiz) editor.replace(state.drafts[step.id] ?? step.starter);
  resetView();
  if (isQuiz) updateQuizResult();
  if (focus) $("step-content").focus({ preventScroll: true });
}

function showStatus(message, kind = "") {
  $("run-status").textContent = message;
  $("run-status").dataset.kind = kind;
  if (kind === "error") {
    $("editor-error").textContent = message;
    $("editor-error").hidden = false;
    baseMap.say(message, "error");
    logEvent(message, "error");
  }
}

function logEvent(message, kind = "") {
  const list = $("execution-events");
  const entry = element("li", message);
  entry.dataset.kind = kind;
  list.append(entry);
  list.hidden = false;
  $("empty-events").hidden = true;
  list.scrollTop = list.scrollHeight;
}

function syncControls() {
  const playing = animation !== undefined;
  const pendingSteps = Boolean(trace && timelinePosition < trace.steps.length);
  $("run-code").disabled = Boolean(run) || playing;
  $("step-code").disabled = Boolean(run) || playing;
  $("pause-code").disabled = Boolean(run) || !pendingSteps;
  $("pause-code").textContent = pendingSteps && !playing ? "Продолжить" : "Пауза";
  $("stop-code").disabled = !run && !pendingSteps;
}

function stopActivity() {
  run?.stop();
  run = undefined;
  clearTimeout(animation);
  animation = undefined;
}

function resetView(keepLog = false) {
  clearTimeout(slotTransition);
  trace = undefined;
  timelinePosition = 0;
  executionLine = undefined;
  errorLine = undefined;
  link = {};
  selectedSlotName = undefined;
  plannedAssignments = activeStep.id === "quiz" ? new Map() : editor.assignments;
  seenSlots = new Set();
  $("editor-error").hidden = true;
  if (!keepLog) {
    $("original-error").hidden = true;
    $("original-error").open = false;
    $("program-output").textContent = "";
    $("program-output").hidden = true;
    $("empty-output").hidden = false;
    $("execution-events").replaceChildren();
    $("execution-events").hidden = true;
    $("empty-events").hidden = false;
  }
  baseMap.reset(state.buildings, activeStep.id === "delivery");
  renderSlots([]);
  $("slot-update").textContent = plannedAssignments.size
    ? "Серые ячейки ожидают выполнения." : "Имя появится в ячейке после присваивания в редакторе.";
  refreshLinks();
  showStatus("");
  syncControls();
}

function slotValue(slot) {
  if (slot.type === "True") return "Да · True";
  if (slot.type === "False") return "Нет · False";
  return slot.value;
}

function showSlotDetail() {
  const slot = visibleSlots.find(({ name }) => name === selectedSlotName);
  const detail = $("slot-detail");
  const pending = selectedSlotName && slotButtons.get(selectedSlotName)?.dataset.type === "pending";
  detail.hidden = !slot && !pending;
  if (slot) detail.textContent = `${slot.name} = ${slotValue(slot)} · ${variableTypes[slot.type].label}`;
  else if (pending) detail.textContent = `${selectedSlotName} · Ожидает выполнения`;
}

function inspectSlot(name) {
  selectedSlotName = name;
  link = { slot: name };
  if (slotButtons.get(name)?.parentElement === $("slot-overflow")) toggleOverflow(true);
  baseMap.openStorage(name);
  showSlotDetail();
  refreshLinks();
}

function toggleOverflow(open) {
  $("slot-overflow").hidden = !open;
  $("slot-overflow-button").setAttribute("aria-expanded", String(open));
}

function makeTypeMark(key) {
  const { code, icon } = variableTypes[key];
  const mark = element("span", null, "type-mark");
  mark.dataset.type = key;
  mark.setAttribute("aria-hidden", "true");
  if (icon) {
    const image = new Image(80, 80);
    image.alt = "";
    image.src = spriteURL(icon);
    mark.append(image);
  } else if (key !== "array" && key !== "list") {
    const symbols = { tuple: "( )", dict: "{ }", NoneType: "∅" };
    mark.textContent = symbols[key] ?? code;
  }
  return mark;
}

function renderLegend() {
  const item = (keys, note) => {
    const { label, code } = variableTypes[keys[0]];
    const row = element("li");
    const marks = element("span", null, "legend-marks");
    marks.append(...keys.map(makeTypeMark));
    const description = element("span", label, "legend-label");
    description.append(element("code", note ?? code));
    row.append(marks, description);
    return row;
  };
  $("legend-types").append(
    item(["str"]), item(["int"]), item(["float"]),
    item(["True", "False"], "bool · да / нет"),
    item(["list"]), item(["array"]),
  );
  $("legend-extra").append(...["tuple", "dict", "NoneType"].map((key) => item([key])));
}

function makeSlot(name) {
  const button = element("button", null, "slot");
  button.type = "button";
  button.dataset.slot = name;
  button.append(element("span", name, "slot-label"), element("span", null, "slot-value"));
  button.addEventListener("click", () => inspectSlot(name));
  return button;
}

function arrangeSlots(area, ordered) {
  for (const [index, node] of ordered.entries()) {
    if (node !== area.children[index]) area.insertBefore(node, area.children[index] ?? null);
  }
  while (area.children.length > ordered.length) area.lastElementChild.remove();
}

function sameCollection(previous, current) {
  if (!previous || !current) return previous === current;
  return previous.id === current.id && previous.size === current.size
    && current.items.every((item, index) => item === previous.items[index]);
}

function showSlotUpdates(changed, previous) {
  const output = $("slot-update");
  if (!changed.length) {
    const removed = [...previous.keys()].filter((name) => !slotButtons.has(name));
    if (removed.length) {
      clearTimeout(slotTransition);
      output.textContent = `Удалено · ${removed.join(", ")}`;
    }
    return;
  }
  clearTimeout(slotTransition);
  const updated = changed.some((slot) => previous.has(slot.name));
  const pieces = changed.slice(0, 2);
  const more = changed.length > pieces.length ? ` · и ещё ${changed.length - pieces.length}` : "";
  const caption = updated ? "Обновилось" : "Появилось";
  const stable = `${caption} · ${pieces.map((slot) => `${slot.name} = ${slotValue(slot)}`).join(" · ")}${more}`;
  const transitions = pieces.map((slot) => {
    const old = previous.get(slot.name);
    return old ? `${slot.name} · ${slotValue(old)} → ${slotValue(slot)}` : `${slot.name} = ${slotValue(slot)}`;
  });
  output.textContent = updated ? `Обновилось · ${transitions.join(" · ")}${more}` : stable;
  if (updated) slotTransition = setTimeout(() => { output.textContent = stable; }, 1600);
}

function renderSlots(slots) {
  const previous = new Map(visibleSlots.map((slot) => [slot.name, slot]));
  const previousButtons = slotButtons;
  const focused = document.activeElement?.dataset.slot;
  const changed = [];
  visibleSlots = slots;
  const runningSlots = new Map(slots.map((slot) => [slot.name, slot]));
  for (const { name } of slots) seenSlots.add(name);
  const display = new Map();
  for (const name of plannedAssignments.keys()) {
    if (!seenSlots.has(name) || runningSlots.has(name)) display.set(name, runningSlots.get(name));
  }
  for (const slot of slots) display.set(slot.name, slot);
  slotButtons = new Map();
  const buttons = [...display].map(([name, slot]) => {
    const button = previousButtons.get(name) ?? makeSlot(name);
    slotButtons.set(name, button);
    if (!slot) {
      if (button.dataset.type !== "pending") {
        button.dataset.type = "pending";
        button.classList.remove("is-updated");
        button.querySelector(".type-mark")?.remove();
        button.lastElementChild.textContent = "Ожидает";
        button.title = `${name} · Ожидает выполнения`;
        button.setAttribute("aria-label", button.title);
      }
      return button;
    }
    const type = variableTypes[slot.type];
    const value = slotValue(slot);
    if (button.dataset.type !== slot.type) {
      button.dataset.type = slot.type;
      button.querySelector(".type-mark")?.remove();
      button.insertBefore(makeTypeMark(slot.type), button.lastElementChild);
    }
    const old = previous.get(name);
    const updated = old?.type !== slot.type || old?.value !== slot.value || !sameCollection(old?.collection, slot.collection);
    button.classList.toggle("is-updated", updated);
    if (updated) {
      changed.push(slot);
      button.title = `${slot.name} = ${value} · ${type.label} (${type.code})`;
      button.setAttribute("aria-label", button.title);
      const preview = slot.type === "array" ? `[${slot.collection.items.slice(0, 3).join(", ")}${slot.collection.size > 3 ? ", …" : ""}]`
        : slot.type === "True" ? "Да" : slot.type === "False" ? "Нет"
        : slot.type === "str" ? slot.value.replace(/^(['"])(.*)\1$/s, "$2") : slot.value;
      button.lastElementChild.textContent = preview;
    }
    return button;
  });

  arrangeSlots($("variable-slots"), [...buttons.slice(0, HOTBAR_SIZE), ...emptyInventorySlots.slice(buttons.length)]);
  arrangeSlots($("slot-overflow"), buttons.slice(HOTBAR_SIZE));
  const extra = buttons.length - HOTBAR_SIZE;
  const overflow = $("slot-overflow-button");
  overflow.hidden = extra <= 0;
  overflow.textContent = `+${extra}`;
  overflow.setAttribute("aria-label", `Дополнительные переменные: ${extra}`);
  const changingNames = new Set(changed.map(({ name }) => name));
  overflow.classList.toggle("is-updated", buttons.slice(HOTBAR_SIZE).some((button) => changingNames.has(button.dataset.slot)));
  if (extra <= 0) toggleOverflow(false);
  if (focused && document.activeElement !== slotButtons.get(focused)) slotButtons.get(focused)?.focus({ preventScroll: true });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const { name } of changed) {
      slotButtons.get(name).lastElementChild.animate(
        [{ transform: "translateY(3px)", opacity: .45 }, { transform: "translateY(0)", opacity: 1 }],
        { duration: 230, easing: "ease-out" },
      );
    }
  }
  showSlotUpdates(changed, previous);
  showSlotDetail();
  return changed;
}

function refreshLinks() {
  const lines = [];
  let creation;
  const playedSteps = trace?.steps.slice(0, timelinePosition) ?? [];
  const executed = new Set(playedSteps.map((step) => step.line));
  if (link.slot && slotButtons.get(link.slot)?.dataset.type === "pending") {
    const matching = [...(plannedAssignments.get(link.slot) ?? [])];
    lines.push(...matching);
    creation = matching[0];
  }
  if (trace) {
    if (link.slot) {
      for (const [line, refs] of Object.entries(trace.references)) {
        if (refs.write.includes(link.slot)) {
          lines.push(Number(line));
        } else if (refs.read.includes(link.slot)) {
          lines.push(Number(line));
        }
      }
      creation ??= playedSteps.find((step) => trace.references[step.line]?.write.includes(link.slot))?.line;
    } else if (link.line && executed.has(link.line)) {
      lines.push(link.line);
    }
  }
  if (executionLine) lines.push(executionLine);
  if (errorLine) lines.push(errorLine);
  editor.mark(lines, executionLine, creation, errorLine);
  const refs = link.line && executed.has(link.line) ? trace.references[link.line] : undefined;
  const linkedNames = [];
  for (const [name, button] of slotButtons) {
    const pending = button.dataset.type === "pending" && plannedAssignments.get(name)?.has(link.line);
    const linked = name === link.slot || Boolean(pending || refs?.write.includes(name) || refs?.read.includes(name));
    button.classList.toggle("is-linked", linked);
    if (linked) linkedNames.push(name);
  }
  baseMap.highlightMaterials(linkedNames);
}

function showOriginal(message) {
  $("error-text").textContent = message;
  $("original-error").hidden = !message;
}

function finishPlayback() {
  animation = undefined;
  if (trace.error) {
    errorLine = trace.error.line;
    executionLine = undefined;
    const lineMessage = errorLine ? `Строка ${errorLine}. ` : "";
    showStatus(lineMessage + explainPythonError(trace.error), "error");
    showOriginal(trace.error.original);
  } else if (trace.feedback) {
    showStatus(trace.feedback, activeStep.id === "passport" ? "error" : "hint");
  } else {
    const id = activeStep.id;
    if (!stepPassed(id)) {
      if (id === "passport") state.missionPassed = true;
      else if (id === "delivery") {
        state.deliveryPassed = true;
        const { id: building, x, y } = deliveryTask.site;
        if (!state.buildings.some((site) => site.id === building || (site.x === x && site.y === y))) {
          state.buildings.push({ id: building, x, y });
        }
      } else state.practice.push(id);
      save();
      updateProgress();
    }
    const message = id === "passport"
      ? (lessonPassed() ? "✓ Миссия выполнена. Урок пройден!" : "✓ Миссия выполнена. Перейди к проверке.")
      : id === "delivery" ? "✓ Радиопост построен" : "✓ Программа выполнена";
    showStatus(message, "success");
  }
  refreshLinks();
  syncControls();
}

function advance() {
  const step = trace.steps[timelinePosition++];
  executionLine = step.line;
  link = { line: step.line };
  const changed = renderSlots(step.slots);
  const writes = trace.references[step.line]?.write;
  const stored = changed.filter((slot) => writes?.includes(slot.name));
  baseMap.say(step.speech.trimEnd(), "");
  if (step.speech) {
    const output = $("program-output");
    output.textContent += step.speech;
    output.hidden = false;
    $("empty-output").hidden = true;
    output.scrollTop = output.scrollHeight;
  }
  const deliveryMessage = step.delivery && baseMap.showDelivery(step.delivery, state.buildings);
  baseMap.showCollections(step.slots);
  const description = deliveryMessage || (step.speech ? "Программа вывела текст."
    : stored.length ? `Записал значения: ${stored.map((slot) => slot.name).join(", ")}.`
    : "Команда выполнена.");
  logEvent(`Строка ${step.line} · ${description}`);
  refreshLinks();
  showStatus(`Строка ${step.line}`);
  return step.delivery?.action ? 650 : 410;
}

function play() {
  if (timelinePosition < trace.steps.length) {
    const duration = advance();
    if (timelinePosition < trace.steps.length) {
      animation = setTimeout(play, duration);
      syncControls();
      return;
    }
  }
  finishPlayback();
}

function singleStep() {
  if (timelinePosition < trace.steps.length) advance();
  if (timelinePosition === trace.steps.length) finishPlayback();
  else syncControls();
}

async function startRun(stepwise) {
  stopActivity();
  resetView();
  if (editor.code.length > 15000) {
    showStatus("Код слишком длинный для этого урока. Сократи программу и попробуй снова.", "error");
    return;
  }
  showStatus("Загружаем Python…");
  const execution = runPython(editor.code, activeStep.id, () => showStatus("Программа выполняется…"));
  run = execution;
  syncControls();
  const response = await execution.result;
  if (run !== execution) return;
  run = undefined;
  if (response.type === "result") {
    trace = activeStep.id === "delivery" ? withDelivery(response.result) : response.result;
    if (stepwise) singleStep();
    else play();
    return;
  }
  if (response.phase === "timeout") showStatus("Программа выполнялась слишком долго. Проверь, где может повторяться код.", "error");
  else if (response.phase === "load") showStatus("Не удалось загрузить Python. Проверь интернет и попробуй снова.", "error");
  else showStatus("Не удалось выполнить программу. Попробуй запустить её снова.", "error");
  showOriginal(response.message);
  syncControls();
}

function edit(code) {
  state.drafts[activeStep.id] = code;
  save();
  stopActivity();
  resetView();
}

function selectLine(line) {
  if (run || animation !== undefined) return;
  link = { line };
  refreshLinks();
  if (trace && !trace.steps.slice(0, timelinePosition).some((step) => step.line === line) && !errorLine) {
    showStatus("Запусти программу, чтобы увидеть, что делает эта строка.");
  }
}

const editorHost = $("editor");
const initialCode = state.drafts[activeStep.id] ?? activeStep.starter ?? lessonSteps[0].starter;
editorHost.replaceChildren();
const editor = createEditor(editorHost, initialCode, edit, selectLine);
const baseMap = createBaseMap(inspectSlot);
const emptyInventorySlots = Array.from({ length: HOTBAR_SIZE }, (_, index) => element("span", String(index + 1), "slot-empty"));
renderLegend();
renderOutline();
renderStepButtons();
renderQuiz();
updateProgress();
selectStep(activeStep);

$("lesson-quiz").addEventListener("submit", checkQuiz);
$("previous-step").addEventListener("click", () => selectStep(lessonSteps[lessonSteps.indexOf(activeStep) - 1], true));
$("next-step").addEventListener("click", () => selectStep(lessonSteps[lessonSteps.indexOf(activeStep) + 1], true));
$("run-code").addEventListener("click", () => startRun(false));
$("slot-overflow-button").addEventListener("click", () => toggleOverflow($("slot-overflow").hidden));
$("step-code").addEventListener("click", () => {
  if (trace && timelinePosition < trace.steps.length) singleStep();
  else startRun(true);
});
$("pause-code").addEventListener("click", () => {
  if (animation !== undefined) {
    clearTimeout(animation);
    animation = undefined;
    showStatus(`Пауза · строка ${executionLine}`);
    syncControls();
  } else {
    play();
  }
});
$("stop-code").addEventListener("click", () => {
  stopActivity();
  resetView(true);
  showStatus("Выполнение остановлено.");
  logEvent("Выполнение остановлено.");
});
for (const button of document.querySelectorAll("[data-insert]")) {
  button.addEventListener("click", () => editor.insert(button.dataset.insert));
}
