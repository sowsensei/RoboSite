import { basicLessons } from "./basics-data.js?v=8";
import { pythonBrackets } from "./brackets.js";
import { createEditor } from "./editor.js?v=3";
import { explainPythonError, runPython } from "./runtime.js?v=5";

const STORAGE_KEY = "robosite.python-basics.v2";
const REQUIRE_LESSON_ORDER = false;
const BOX_IMAGE = "/assets/python/basics/value-box-v2.webp";
const TRACK_LENGTH = 6;
const $ = (id) => document.getElementById(`basics-${id}`);
const keys = basicLessons.flatMap(({ id, exercises }) => exercises.map((task) => `${id}:${task.id}`));

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return {
      lesson: saved?.lesson,
      exercise: saved?.exercise,
      drafts: Object.fromEntries(keys
        .filter((key) => typeof saved?.drafts?.[key] === "string")
        .map((key) => [key, saved.drafts[key]])),
      completed: new Set(keys.filter((key) => Array.isArray(saved?.completed) && saved.completed.includes(key))),
    };
  } catch {
    return { drafts: {}, completed: new Set() };
  }
}

const state = readState();
let activeLesson = basicLessons[0];
let activeExercise = activeLesson.exercises[0];
let execution;
let movement;
let variablePlayback;

const lessonLinks = basicLessons.map(({ title, robot }, index) => {
  const item = document.createElement("li");
  const link = document.createElement("a");
  const number = document.createElement("span");
  number.className = "basics-lesson-number";
  number.setAttribute("aria-hidden", "true");
  number.textContent = String(index + 1);
  link.append(number, title);
  item.append(link);
  $(robot ? "robot-lessons" : "lessons").append(item);
  return link;
});

function saveState() {
  try {
    const { lesson, exercise, drafts, completed } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ lesson, exercise, drafts, completed: [...completed] }));
  } catch {
    $("save").textContent = "Этот браузер не разрешил сохранить код и прогресс.";
  }
}

function taskKey(lesson, exercise) {
  return `${lesson.id}:${exercise.id}`;
}

function completed(lesson, exercise) {
  return state.completed.has(taskKey(lesson, exercise));
}

function previousExercise(lesson, exercise) {
  if (exercise.continues) return lesson.exercises.find((task) => task.id === exercise.continues);
}

function exerciseLocked(lesson, exercise) {
  const previous = previousExercise(lesson, exercise);
  if (previous && !completed(lesson, previous)) return true;
  return Boolean(exercise.independent && lesson.exercises.some((task) => !task.independent && !completed(lesson, task)));
}

function nextExercise(lesson) {
  return lesson.exercises.find((exercise) => !completed(lesson, exercise) && !exerciseLocked(lesson, exercise));
}

function lessonCompleted(lesson) {
  return lesson.exercises.every((exercise) => completed(lesson, exercise));
}

function lastAvailableLessonIndex() {
  if (!REQUIRE_LESSON_ORDER) return basicLessons.length - 1;
  const firstIncomplete = basicLessons.findIndex((lesson) => !lessonCompleted(lesson));
  return firstIncomplete < 0 ? basicLessons.length - 1 : firstIncomplete;
}

function renderProgress() {
  const passedLessons = basicLessons.map(lessonCompleted);
  const count = passedLessons.filter(Boolean).length;
  const lastAvailable = lastAvailableLessonIndex();
  $("count").textContent = `Пройдено ${count} из ${basicLessons.length}`;
  $("progress").max = basicLessons.length;
  $("progress").value = count;
  for (const [index, link] of lessonLinks.entries()) {
    const lesson = basicLessons[index];
    const locked = index > lastAvailable;
    const passed = passedLessons[index];
    link.firstChild.textContent = locked ? "🔒" : passed ? "✓" : String(index + 1);
    link.dataset.completed = String(passed);
    if (locked) {
      link.removeAttribute("href");
      link.setAttribute("role", "link");
      link.setAttribute("aria-disabled", "true");
    } else {
      link.href = `#${lesson.id}`;
      link.removeAttribute("role");
      link.removeAttribute("aria-disabled");
    }
    const status = locked ? ". Закрыт" : passed ? ". Пройден" : "";
    link.setAttribute("aria-label", `Урок ${index + 1}. ${lesson.title}${status}`);
    if (lesson === activeLesson) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const [index, button] of Array.from($("exercises").children).entries()) {
    const exercise = activeLesson.exercises[index];
    const passedTask = completed(activeLesson, exercise);
    const locked = exerciseLocked(activeLesson, exercise);
    const title = exercise.title ?? "Самостоятельная работа";
    button.textContent = passedTask ? `✓ ${title}` : title;
    button.disabled = locked;
    button.dataset.completed = String(passedTask);
    button.setAttribute("aria-pressed", String(exercise === activeExercise));
  }
  const practicePending = activeLesson.exercises.some((exercise) => exerciseLocked(activeLesson, exercise));
  const note = activeExercise.independent
    ? "Набери код вручную. За примерами можно вернуться к тренировочным заданиям выше."
    : practicePending ? "Самостоятельная работа откроется после упражнений с образцом." : "";
  $("exercise-note").textContent = note;
  $("exercise-note").hidden = !note;
  const index = basicLessons.indexOf(activeLesson);
  const next = basicLessons[index + 1];
  $("next").hidden = !next || index + 1 > lastAvailable;
  if (next) $("next").href = `#${next.id}`;
  const nextTask = nextExercise(activeLesson);
  $("next-exercise").hidden = !nextTask || !completed(activeLesson, activeExercise);
  $("next-exercise").textContent = nextTask?.continues === activeExercise.id
    ? "Продолжить с этим кодом →"
    : "Следующее задание →";
}

function valueLabel(text) {
  const label = document.createElement("span");
  label.className = "basics-value-label";
  label.textContent = text;
  return label;
}

function showVariable(name, slot, previous) {
  if (!slot) {
    $("values").replaceChildren();
    $("caption").textContent = previous ? `Переменная ${name} удалена.` : activeLesson.caption;
    return;
  }
  let box = $("values").querySelector(".basics-value-box");
  if (!box) {
    const item = document.createElement("div");
    box = document.createElement("span");
    box.className = "basics-value-box";
    const image = document.createElement("img");
    image.src = BOX_IMAGE;
    image.alt = "";
    image.width = 512;
    image.height = 512;
    box.append(image, document.createElement("code"));
    item.append(box, valueLabel(name));
    $("values").replaceChildren(item);
  }
  box.querySelector("code").textContent = slot.value;
  if (!previous) {
    $("caption").textContent = `В ${name} записали ${slot.value}.`;
    return;
  }
  const before = Number(previous.value);
  const after = Number(slot.value);
  if (previous.type === "int" && slot.type === "int" && Number.isSafeInteger(before) && Number.isSafeInteger(after) && Number.isSafeInteger(after - before)) {
    const delta = after - before;
    const change = delta > 0 ? "увеличилось" : "уменьшилось";
    $("caption").textContent = `${name}: значение ${change} на ${Math.abs(delta)}. Теперь ${slot.value}.`;
  } else {
    $("caption").textContent = `${name}: ${previous.value} → ${slot.value}.`;
  }
}

function renderValues(result) {
  clearTimeout(variablePlayback);
  const { values, live, caption } = activeLesson;
  const { watch } = activeExercise;
  const panel = $("values");
  const isList = live === "parts";
  panel.classList.toggle("basics-list-values", isList);
  panel.classList.toggle("basics-variable-values", Boolean(watch));
  if (watch) {
    panel.replaceChildren();
    const frames = [];
    for (const slots of [...(result?.steps ?? []).map((step) => step.slots), result?.values ?? []]) {
      const current = slots.find(({ name }) => name === watch);
      const previous = frames.at(-1);
      if (current?.type !== previous?.type || current?.value !== previous?.value) frames.push(current);
    }
    if (frames.length === 0) {
      showVariable(watch);
      return;
    }
    const play = (index) => {
      showVariable(watch, frames[index], frames[index - 1]);
      if (index + 1 < frames.length) variablePlayback = setTimeout(() => play(index + 1), 650);
    };
    play(Math.max(0, frames.length - 6));
    return;
  }
  if (!values) {
    panel.replaceChildren();
    $("caption").textContent = "";
    return;
  }
  const slot = result?.values?.find(({ name }) => name === live);
  const collection = isList ? slot?.collection : undefined;
  const visible = collection ? collection.items.slice(0, 5).map((text) => ({ text })) : values;
  panel.replaceChildren(...visible.map(({ type, text }, index) => {
    const item = document.createElement("div");
    const label = document.createElement("code");
    label.className = "basics-literal";
    label.textContent = text;
    item.append(label, valueLabel(isList ? `[${index}]` : type));
    return item;
  }));
  $("caption").textContent = collection?.size > visible.length
    ? `Первые ${visible.length} ячеек. Всего элементов: ${collection.size}.`
    : caption;
}

function selectedScenario() {
  return activeExercise.scenarios?.[Number($("scene").value)];
}

function renderTrack(moves = []) {
  const scene = selectedScenario();
  if (!scene) return;
  movement?.cancel();
  const position = moves.at(-1) ?? 0;
  const left = (cell) => `${100 * (cell + 0.5) / TRACK_LENGTH}%`;
  $("track").dataset.position = String(position);
  $("robbie").style.left = left(position);
  if (moves.length && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    movement = $("robbie").animate([0, ...moves].map((cell) => ({ left: left(cell) })), {
      duration: moves.length * 240,
      easing: "linear",
    });
  }
  $("cells").replaceChildren(...Array.from({ length: TRACK_LENGTH }, (_, index) => {
    const cell = document.createElement("li");
    cell.textContent = index === scene.wall ? "▥" : String(index);
    cell.setAttribute("aria-label", index === scene.wall ? `Клетка ${index}, стена` : `Клетка ${index}`);
    if (index >= scene.wall) cell.classList.add("basics-wall");
    return cell;
  }));
  $("position").textContent = `Робби на клетке ${position}. Стена на клетке ${scene.wall}.`;
}

function renderResultLines(target, lines, mismatchLine, missingLabel) {
  target.hidden = !lines.length && mismatchLine === undefined;
  if (mismatchLine === undefined) {
    target.textContent = lines.join("\n");
    return;
  }
  const before = lines.slice(0, mismatchLine);
  const after = lines.slice(mismatchLine + 1);
  const mark = document.createElement("mark");
  mark.className = "basics-output-mismatch";
  mark.textContent = (lines[mismatchLine] ?? missingLabel) || "\u00a0";
  target.replaceChildren(
    before.length ? before.join("\n") + "\n" : "",
    mark,
    after.length ? "\n" + after.join("\n") : "",
  );
}

function showExpected({ expectedOutput, mismatchLine } = {}) {
  const scene = selectedScenario();
  const output = expectedOutput ?? scene?.output ?? activeExercise.output;
  let message = "";
  if (scene) {
    const position = scene.moves.at(-1);
    message = position === undefined ? "Робби останется на стартовой клетке." : `Робби окажется на клетке ${position}.`;
  }
  if (output?.length === 0) message += " Консоль останется пустой.";
  $("expected-message").hidden = !message;
  $("expected-message").textContent = message.trim();
  renderResultLines($("expected"), output ?? [], mismatchLine, "Здесь строки нет");
}

function showStatus(message, kind = "") {
  $("status").textContent = message;
  $("status").dataset.kind = kind;
}

function setRunning(running) {
  $("run").dataset.running = String(running);
  $("run").setAttribute("aria-label", running ? "Остановить" : "Запустить");
  $("check").disabled = running;
  $("insert-example").disabled = running;
}

function stopRun() {
  execution?.stop();
  execution = undefined;
  setRunning(false);
}

function clearResult() {
  $("output").textContent = "";
  $("output").hidden = true;
  $("empty").hidden = false;
  $("empty").innerHTML = 'Здесь появится текст из <code>print()</code>.';
  $("original").hidden = true;
  $("error").textContent = "";
  showStatus("");
  showExpected();
  editor.mark([]);
  renderValues();
  renderTrack();
}

function selectExercise(exercise) {
  if (exerciseLocked(activeLesson, exercise)) return;
  stopRun();
  activeExercise = exercise;
  const key = taskKey(activeLesson, exercise);
  const previous = previousExercise(activeLesson, exercise);
  if (previous && state.drafts[key] === undefined) {
    const previousCode = state.drafts[taskKey(activeLesson, previous)];
    if (previousCode !== undefined) state.drafts[key] = previousCode;
  }
  state.exercise = key;
  saveState();
  $("practice-heading").textContent = exercise.independent ? "Самостоятельная работа" : "Теперь твоя очередь";
  $("insert-example").hidden = Boolean(exercise.independent);
  $("task").innerHTML = exercise.task;
  $("tools-block").hidden = Boolean(exercise.independent);
  $("tools").replaceChildren(...(exercise.tools ?? []).map((tool) => {
    const item = document.createElement("li");
    const notation = document.createElement("code");
    notation.textContent = tool;
    item.append(notation);
    return item;
  }));
  $("tools-note").hidden = !exercise.toolsNote;
  $("tools-note").innerHTML = exercise.toolsNote ?? "";
  $("hint").hidden = Boolean(exercise.independent);
  $("hint").querySelector("p").innerHTML = exercise.hint ?? "";
  $("hint").open = false;
  $("scene").replaceChildren(...(exercise.scenarios ?? []).map(({ label }, index) => new Option(label, index)));
  $("scene-label").hidden = !exercise.scenarios || exercise.scenarios.length < 2;
  editor.replace(state.drafts[key] ?? exercise.starter ?? "");
  clearResult();
  renderProgress();
}

function renderExample(source) {
  const nodes = [];
  let start = 0;
  for (const { from, className } of pythonBrackets(source)) {
    if (from > start) nodes.push(document.createTextNode(source.slice(start, from)));
    const bracket = document.createElement("span");
    bracket.className = className;
    bracket.textContent = source[from];
    nodes.push(bracket);
    start = from + 1;
  }
  nodes.push(document.createTextNode(source.slice(start)));
  $("example").replaceChildren(...nodes);
}

function selectLesson(lesson, focus = false) {
  const savedTask = lesson.exercises.find((exercise) => taskKey(lesson, exercise) === state.exercise && !exerciseLocked(lesson, exercise));
  activeLesson = lesson;
  state.lesson = lesson.id;
  $("title").textContent = lesson.title;
  $("figure").hidden = Boolean(lesson.robot);
  $("field").hidden = !lesson.robot;
  const description = document.createElement("p");
  description.innerHTML = lesson.description;
  $("description").replaceChildren(description);
  renderExample(lesson.example);
  $("exercises").hidden = lesson.exercises.length < 2;
  $("exercises").replaceChildren(...lesson.exercises.map((exercise) => {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => selectExercise(exercise));
    return button;
  }));
  selectExercise(savedTask ?? nextExercise(lesson) ?? lesson.exercises[0]);
  if (focus) $("title").focus();
}

function showErrorDetails(message) {
  if (!message) return;
  $("error").textContent = message;
  $("original").hidden = false;
}

async function executeCode(check) {
  stopRun();
  clearResult();
  if (editor.code.length > 15000) {
    showStatus("Код слишком длинный для этого урока. Сократи его и попробуй снова.", "error");
    return;
  }

  showStatus("Загружаем Python…");
  setRunning(true);
  const { output, require, values, scenarios, badge, textTest } = activeExercise;
  const exercise = { output, require, values, scenarios, badge, textTest, selectedScenario: Number($("scene").value), preview: !check };
  const run = runPython(editor.code, "course", () => showStatus("Выполняем код…"), exercise);
  execution = run;
  const response = await run.result;
  if (run !== execution) return;
  execution = undefined;
  setRunning(false);

  if (response.type !== "result") {
    const messages = {
      load: "Не удалось загрузить Python. Проверь интернет и попробуй снова.",
      timeout: "Программа выполнялась слишком долго.",
      exercise: "Не удалось загрузить параметры задания. Обнови страницу курса и запусти код снова.",
      run: "Не удалось выполнить программу. Попробуй запустить её снова.",
    };
    showStatus(messages[response.phase] ?? messages.run, "error");
    showErrorDetails(response.message);
    return;
  }

  const result = response.result;
  const { error, feedback, outputLines, mismatchLine } = result;
  renderResultLines($("output"), outputLines, mismatchLine, "Строка не выведена");
  showExpected(result);
  $("empty").textContent = "Программа ничего не вывела.";
  $("empty").hidden = !$("output").hidden || Boolean(error);
  renderValues(result);
  renderTrack(result.moves);

  if (error) {
    const line = error.line ? `Строка ${error.line}. ` : "";
    showStatus(line + explainPythonError(error), "error");
    if (error.line) editor.mark([error.line], undefined, undefined, error.line);
    showErrorDetails(error.original);
    return;
  }
  if (feedback) {
    showStatus(feedback, "error");
    return;
  }
  if (!check) {
    showStatus("Код выполнен.");
    return;
  }

  state.completed.add(taskKey(activeLesson, activeExercise));
  saveState();
  renderProgress();
  showStatus(lessonCompleted(activeLesson) ? "Урок пройден!" : "Задание выполнено!", "success");
}

const editor = createEditor($("editor"), "", (code) => {
  state.drafts[taskKey(activeLesson, activeExercise)] = code;
  saveState();
  stopRun();
  clearResult();
});

function lessonFromHash() {
  return basicLessons.find(({ id }) => location.hash === `#${id}`);
}

function openLesson(requested, focus = false) {
  const nextAvailable = lastAvailableLessonIndex();
  const locked = basicLessons.indexOf(requested) > nextAvailable;
  const lesson = locked ? basicLessons[nextAvailable] : requested;
  $("lock-status").hidden = !locked;
  $("lock-status").textContent = locked
    ? `Урок «${requested.title}» пока закрыт. Пройди предыдущие уроки, чтобы его открыть.`
    : "";
  if (locked) history.replaceState(null, "", `#${lesson.id}`);
  if (!focus || lesson !== activeLesson) selectLesson(lesson, focus);
}

$("order-note").hidden = !REQUIRE_LESSON_ORDER;
openLesson(lessonFromHash() ?? basicLessons.find(({ id }) => id === state.lesson) ?? basicLessons[0]);
$("course").hidden = false;

window.addEventListener("hashchange", () => {
  const lesson = lessonFromHash();
  if (lesson) openLesson(lesson, true);
});
$("run").addEventListener("click", () => {
  if (execution) {
    stopRun();
    showStatus("Выполнение остановлено.");
  } else {
    executeCode(false);
  }
});
$("check").addEventListener("click", () => executeCode(true));
$("insert-example").addEventListener("click", () => {
  if (activeExercise.independent) return;
  editor.insert(activeLesson.example, { from: 0, to: editor.code.length });
  $("workspace").scrollIntoView({ block: "nearest" });
});
$("scene").addEventListener("change", () => {
  stopRun();
  clearResult();
});
$("next-exercise").addEventListener("click", () => {
  const next = nextExercise(activeLesson);
  if (next) {
    selectExercise(next);
    $("exercises").querySelector('[aria-pressed="true"]').focus();
  }
});
for (const button of $("course").querySelectorAll("[data-insert]")) {
  button.addEventListener("click", () => editor.insert(button.dataset.insert));
}

function requireManualEntry(event) {
  if (!activeExercise.independent) return;
  event.preventDefault();
  event.stopPropagation();
  showStatus("В самостоятельной работе набери код вручную.");
}

document.addEventListener("copy", (event) => {
  if (!activeExercise.independent) return;
  if ($("editor").contains(event.target)) {
    requireManualEntry(event);
    return;
  }
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const examples = $("course").querySelectorAll(".basics-theory code, .basics-task code, .basics-hint code");
  if ([...examples].some((example) => range.intersectsNode(example))) {
    requireManualEntry(event);
  }
}, true);

for (const type of ["paste", "drop", "cut"]) {
  $("editor").addEventListener(type, requireManualEntry, true);
}
$("editor").addEventListener("beforeinput", (event) => {
  if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") requireManualEntry(event);
}, true);
