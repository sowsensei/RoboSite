import { createGuide } from "./guide.js";
import { createProgressSaver, MAX_SOURCE_LENGTH } from "./progress.js";
import { stages, sandboxLesson } from "./stages.js?v=13";
import { pythonBrackets } from "./brackets.js";
import { createEditor } from "./editor.js?v=4";
import { explainPythonError, runPython } from "./runtime.js?v=8";
import { isStageLocked, isExerciseLocked, isLessonLocked } from "./course-access.js";

const STORAGE_KEY = "robosite.python-basics.v2";
const BOX_IMAGE = "/assets/python/basics/value-box-v2.webp";
const TRACK_LENGTH = 6;
const $ = (id) => document.getElementById(`basics-${id}`);
const basicLessons = stages.flatMap(({ lessons }) => lessons);
const stageByLesson = new Map(stages.flatMap((stage) => stage.lessons.map((lesson) => [lesson, stage])));
const pages = [...basicLessons, sandboxLesson];
const keys = pages.flatMap(({ id, exercises }) => exercises.map((task) => `${id}:${task.id}`));

let portalSession;
let savedServerState;
let startGuide;
try {
  portalSession = await window.RoboPortal.session();
  if (portalSession.role === 'student') {
    const response = await fetch('/api/progress', { cache: 'no-store' });
    if (!response.ok) throw new Error('Не удалось загрузить прогресс.');
    const data = await response.json();
    savedServerState = data.progress.python;
    if (data.python_guide) startGuide = createGuide(data.python_guide);
  }
} catch (error) {
  document.querySelector('#basics-save').textContent = 'Не удалось загрузить профиль. Обновите страницу.';
  throw error;
}
function readState() {
  try {
    const saved = portalSession.role === 'student' ? savedServerState : JSON.parse(localStorage.getItem(STORAGE_KEY));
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
let visibleStage;
let previousFrontier;

const stageLinks = stages.map(({ title }) => {
  const item = document.createElement("li");
  const link = document.createElement("a");
  const number = document.createElement("span");
  const name = document.createElement("span");
  const status = document.createElement("span");
  link.className = "basics-stage";
  number.className = "basics-stage-number";
  number.setAttribute("aria-hidden", "true");
  name.className = "basics-stage-name";
  name.textContent = title;
  status.className = "basics-stage-status";
  link.append(number, name, status);
  item.append(link);
  $("stages").append(item);
  return { link, number, status };
});

const lessonLinks = new Map(basicLessons.map((lesson) => {
  const item = document.createElement("li");
  const link = document.createElement("a");
  const number = document.createElement("span");
  number.className = "basics-lesson-number";
  number.setAttribute("aria-hidden", "true");
  link.href = `#${lesson.id}`;
  link.append(number, lesson.title);
  item.append(link);
  return [lesson, link];
}));

const saveState = portalSession.role === "student"
  ? createProgressSaver(state, savedServerState, $("save"), (key, code) => {
      if (key === state.exercise) {
        stopRun();
        editor.replace(code);
        clearResult();
      }
    })
  : () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({...state, completed: [...state.completed]}));
      } catch {
        $("save").textContent = "Этот браузер не разрешил сохранить код и прогресс.";
      }
    };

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
  return isExerciseLocked(portalSession.role, lesson, exercise, (task) => completed(lesson, task));
}

function nextExercise(lesson) {
  return lesson.exercises.find((exercise) => !completed(lesson, exercise) && !exerciseLocked(lesson, exercise));
}

function lessonCompleted(lesson) {
  return lesson.exercises.every((exercise) => completed(lesson, exercise));
}

function courseProgress() {
  const passed = new Set(basicLessons.filter(lessonCompleted));
  const firstIncomplete = stages.findIndex(({ lessons }) => lessons.some((lesson) => !passed.has(lesson)));
  return { passed, frontier: firstIncomplete < 0 ? stages.length : firstIncomplete };
}

function entryLesson(stage, passed) {
  return stage.lessons.find((lesson) => !passed.has(lesson)) ?? stage.lessons[0];
}

function renderStages(stage, passed, frontier) {
  const advanced = previousFrontier !== undefined && frontier > previousFrontier;
  if (advanced) {
    $("stage-announcement").textContent = stages[frontier]
      ? `Открылся этап «${stages[frontier].title}».`
      : "Все этапы курса пройдены!";
  }
  for (const [index, candidate] of stages.entries()) {
    const { link, number, status } = stageLinks[index];
    const count = candidate.lessons.filter((lesson) => passed.has(lesson)).length;
    const locked = isStageLocked(portalSession.role, index, frontier);
    const done = candidate.lessons.every((lesson) => passed.has(lesson));
    link.dataset.state = locked ? "locked" : done ? "complete" : "open";
    link.style.setProperty("--stage-progress", `${count / candidate.lessons.length * 100}%`);
    number.textContent = done ? "✓" : String(index + 1);
    status.textContent = locked ? "Закрыт" : done ? "Пройден" : `${count} из ${candidate.lessons.length} уроков`;
    if (advanced) link.classList.toggle("basics-stage-revealed", index === frontier);
    if (locked) {
      link.removeAttribute("href");
      link.setAttribute("role", "link");
      link.setAttribute("aria-disabled", "true");
    } else {
      const lesson = candidate === stage ? activeLesson : entryLesson(candidate, passed);
      link.href = `#${lesson.id}`;
      link.removeAttribute("role");
      link.removeAttribute("aria-disabled");
    }
    link.setAttribute("aria-label", `Этап ${index + 1}. ${candidate.title}. ${status.textContent}`);
    if (candidate === stage) link.setAttribute("aria-current", "step");
    else link.removeAttribute("aria-current");
  }
  previousFrontier = frontier;
  if (activeLesson.sandbox) $("sandbox-link").setAttribute("aria-current", "page");
  else $("sandbox-link").removeAttribute("aria-current");
}

function renderLessonList(stage, passed) {
  if (stage !== visibleStage) {
    const lessons = stage?.lessons ?? [];
    // The exercise list belongs to the active lesson and moves between stage menus.
    $("roadmap").append($("exercises"));
    $("lessons").replaceChildren(...lessons.map((lesson) => lessonLinks.get(lesson).parentElement));
    $("nav-heading").textContent = stage?.title ?? "";
    $("roadmap").scrollTop = 0;
    visibleStage = stage;
  }
  if (!stage) return;
  const count = stage.lessons.filter((lesson) => passed.has(lesson)).length;
  $("nav-progress").textContent = `Пройдено ${count} из ${stage.lessons.length}`;
  for (const [index, lesson] of stage.lessons.entries()) {
    const link = lessonLinks.get(lesson);
    const done = passed.has(lesson);
    const locked = isLessonLocked(portalSession.role, lesson, stage.lessons, passed);
    link.firstChild.textContent = done ? "✓" : String(index + 1);
    link.dataset.completed = String(done);
    link.setAttribute("aria-label", `Урок ${index + 1}. ${lesson.title}${done ? ". Пройден" : locked ? ". Закрыт" : ""}`);
    if (locked) { link.removeAttribute("href"); link.setAttribute("aria-disabled", "true"); }
    else { link.href = `#${lesson.id}`; link.removeAttribute("aria-disabled"); }
    if (lesson === activeLesson) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (activeLesson.sandbox) return;
  const activeItem = lessonLinks.get(activeLesson)?.parentElement;
  if (activeItem) activeItem.append($('exercises'));
}

function renderProgress() {
  const { passed, frontier } = courseProgress();
  const stage = stageByLesson.get(activeLesson);
  $("count").textContent = frontier === stages.length
    ? `Курс пройден · ${passed.size} из ${basicLessons.length}`
    : `Пройдено ${passed.size} из ${basicLessons.length}`;
  $("progress").max = basicLessons.length;
  $("progress").value = passed.size;
  renderStages(stage, passed, frontier);
  renderLessonList(stage, passed);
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
    ? activeLesson.group === "control"
      ? "Набери решение вручную. К пройденным урокам можно вернуться через меню курса."
      : "Набери код вручную. В примере другие данные. Используй их как подсказку."
    : practicePending ? "Самостоятельная работа откроется после упражнений с образцом." : "";
  $("exercise-note").textContent = note;
  $("exercise-note").hidden = !note;
  const followingLessons = stage?.lessons.slice(stage.lessons.indexOf(activeLesson) + 1);
  const pendingLesson = followingLessons?.find((lesson) => !passed.has(lesson))
    ?? stage?.lessons.find((lesson) => !passed.has(lesson));
  const nextStage = stage && stages[stages.indexOf(stage) + 1];
  const next = pendingLesson ?? (nextStage ? entryLesson(nextStage, passed) : sandboxLesson);
  $("next").hidden = !passed.has(activeLesson);
  $("next").classList.toggle("basics-button-primary", !pendingLesson);
  $("next").href = `#${next.id}`;
  $("next").textContent = pendingLesson
    ? "Следующий урок →"
    : nextStage ? `К этапу «${nextStage.title}» →` : "Открыть песочницу →";
  const nextTask = nextExercise(activeLesson);
  $("next-exercise").hidden = !nextTask || !completed(activeLesson, activeExercise);
  $("check").hidden = Boolean(activeLesson.sandbox) || completed(activeLesson, activeExercise);
  $("task-name").textContent = activeExercise.title ?? (activeExercise.independent ? "Самостоятельная работа" : activeLesson.title);
  $("task-number").textContent = activeLesson.exercises.length > 1
    ? "Задание " + (activeLesson.exercises.indexOf(activeExercise) + 1) + " из " + activeLesson.exercises.length : "";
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
  movement?.cancel();
  $("field").hidden = scene?.wall === undefined;
  if (scene?.wall === undefined) return;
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
  if (scene?.moves) {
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
  $("check").classList.remove("ready");
  $("output").closest("section").classList.remove("matched");
  $("output").textContent = "";
  $("output").hidden = true;
  $("empty").hidden = false;
  $("empty").innerHTML = 'Нажми «Запустить», чтобы увидеть результат.';
  $("original").hidden = true;
  $("error").textContent = "";
  showStatus("");
  showExpected();
  editor.mark([]);
  renderValues();
  renderTrack();
}

function selectExercise(exercise, initial = false) {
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
  const example = exercise.example ?? activeLesson.example ?? "";
  const sandbox = Boolean(activeLesson.sandbox);
  $("practice-heading").textContent = sandbox ? "Рабочая область" : exercise.independent ? "Самостоятельная работа" : "Теперь твоя очередь";
  $("description").firstElementChild.innerHTML = exercise.theory ?? activeLesson.description;
  $("title").textContent = exercise.question ?? activeLesson.title;
  $("figure").hidden = Boolean(exercise.theory) || (!activeLesson.values && !activeLesson.exercises.some(item => item.watch));
  $("sample-result").hidden = !exercise.sampleOutput;
  $("sample-output").textContent = exercise.sampleOutput?.join("\n") ?? "";
  $("course").classList.toggle("intro-lesson", Boolean(exercise.theory));
  $("goal").hidden = sandbox;
  $("workspace").classList.toggle("basics-workspace-free", sandbox);
  $("file-actions").hidden = !sandbox && activeLesson.group !== "control";
  $("import").hidden = !sandbox;
  $("example-card").hidden = !example;
  $("insert-example").hidden = exercise.independent || exercise.manual || !example;
  $("insert-example").textContent = exercise.prefill ? "↺ Вернуть пример" : "↓ Вставить пример";
  $("insert-example").title = exercise.insertLine
    ? "Вставить строку между командами. Ctrl+Z отменит вставку."
    : "Заменить текущий код примером. Ctrl+Z вернёт черновик.";
  renderExample(example);
  $("task").innerHTML = exercise.task;
  const checks = [];
  if (exercise.values) {
    checks.push("Проверка смотрит и на значения в конце программы. Используй имена из задания — " + Object.keys(exercise.values).join(", ") + ".");
  }
  if (!sandbox && exercise.scenarios?.length > 1) {
    checks.push("Для зачёта один и тот же код должен пройти все дорожки. Выбери дорожку в списке «Среда», чтобы увидеть её цель.");
  }
  $("checks").textContent = checks.join(" ");
  $("checks").hidden = !checks.length;
  $("tools-block").hidden = !exercise.tools?.length || Boolean(exercise.sampleOutput && !exercise.toolsNote);
  $("tools").replaceChildren(...(exercise.tools ?? []).map((tool) => {
    const item = document.createElement("li");
    const notation = document.createElement("code");
    notation.textContent = tool;
    item.append(notation);
    return item;
  }));
  $("tools-note").hidden = !exercise.toolsNote;
  $("tools-note").innerHTML = exercise.toolsNote ?? "";
  $("hint").hidden = !exercise.hint;
  $("hint").querySelector("p").innerHTML = exercise.hint ?? "";
  $("hint").open = false;
  $("scene").replaceChildren(...(exercise.scenarios ?? []).map(({ label }, index) => new Option(label, index)));
  $("scene-label").hidden = !exercise.scenarios || exercise.scenarios.length < 2;
  editor.replace(state.drafts[key] ?? exercise.starter ?? (exercise.prefill ? example : ""));
  clearResult();
  renderProgress();
  if (!completed(activeLesson, exercise)) {
    if (exercise.prefill) {
      showStatus(editor.code === example ? "Пример уже в редакторе. Начни со слова «Гараж»."
        : "Открыт твой черновик. Продолжи его или нажми «Вернуть пример», чтобы начать заново.");
    } else if (exercise.insertLine && editor.code.split("\n").filter(line => line.trim()).length === 2) {
      showStatus("Вставь пример между командами и измени число повторений.");
    } else if (exercise.manual) showStatus("Дополни свой код вручную. Посмотри, как работает len() в примере.");
  }
  if (!initial && portalSession.role === "student") {
    const title = exercise.title ?? (exercise.independent ? "Самостоятельная работа" : "");
    window.RoboPortal.post("/api/activity", {
      kind: "lesson", course: "python",
      detail: "Открыт раздел: " + [activeLesson.title, title].filter(Boolean).join(" · "),
    }).catch(() => {});
  }
  if (!initial && !sandbox) requestAnimationFrame(() => startGuide?.());
}

function renderExample(source) {
  const marks = pythonBrackets(source).map(({ from, className }) => ({ from, to: from + 1, className }));
  if (activeLesson.indentGuide) {
    for (const match of source.matchAll(/^ +(?=\S)/gm)) {
      marks.push({ from: match.index, to: match.index + match[0].length, className: "basics-example-indent" });
    }
    marks.sort((first, second) => first.from - second.from);
  }
  const nodes = [];
  let start = 0;
  for (const { from, to, className } of marks) {
    if (from > start) nodes.push(document.createTextNode(source.slice(start, from)));
    const mark = document.createElement("span");
    mark.className = className;
    mark.textContent = source.slice(from, to);
    nodes.push(mark);
    start = to;
  }
  nodes.push(document.createTextNode(source.slice(start)));
  $("example").replaceChildren(...nodes);
}

function selectLesson(lesson, focus = false) {
  const savedTask = lesson.exercises.find((exercise) => taskKey(lesson, exercise) === state.exercise && !exerciseLocked(lesson, exercise));
  activeLesson = lesson;
  state.lesson = lesson.id;
  $("roadmap").hidden = Boolean(lesson.sandbox);
  $("course").classList.toggle("basics-layout-sandbox", Boolean(lesson.sandbox));
  const description = document.createElement("p");
  $("description").replaceChildren(description);
  $("indent-guide").hidden = !lesson.indentGuide;
  $("indent-note").innerHTML = lesson.indentGuide ?? "";
  $("exercises").hidden = lesson.exercises.length < 2;
  $("exercises").replaceChildren(...lesson.exercises.map((exercise) => {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => {
      selectExercise(exercise);
      document.getElementById("lesson").scrollIntoView({ block: "start" });
    });
    return button;
  }));
  const initial = $("course").hidden;
  const exercise = initial && guideMode ? lesson.exercises[0] : savedTask ?? nextExercise(lesson) ?? lesson.exercises[0];
  selectExercise(exercise, initial);
  if (focus) $("title").focus({ preventScroll: true });
}

function showErrorDetails(message) {
  if (!message) return;
  $("error").textContent = message;
  $("original").hidden = false;
}

async function executeCode(check) {
  stopRun();
  clearResult();
  if (editor.code.length > MAX_SOURCE_LENGTH) {
    showStatus("Код слишком длинный для этого урока. Сократи его и попробуй снова.", "error");
    return;
  }

  showStatus("Загружаем Python…");
  setRunning(true);
  const { output, require, values, scenarios, badge, calls } = activeExercise;
  const exercise = { output, require, values, scenarios, badge, calls, selectedScenario: Number($("scene").value), preview: !check };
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
    const missingQuotes = activeExercise.prefill && error.type === "NameError" && /[а-яё]/i.test(error.message);
    showStatus(line + (missingQuotes ? 'Заключи текст в кавычки, например print("Гараж").' : explainPythonError(error)), "error");
    if (error.line) editor.mark([error.line], undefined, undefined, error.line);
    showErrorDetails(error.original);
    return;
  }
  if (activeExercise.insertLine && /^=+$/.test(outputLines[1]) && outputLines[1].length !== 12) {
    showStatus("Получилось знаков «=» — " + outputLines[1].length + ". Нужно 12. Измени число после *.", "error");
    return;
  }
  if (activeExercise.prefill && outputLines[1] === "Команда:Искра") {
    showStatus("После двоеточия нужен пробел. Поставь его перед закрывающей кавычкой в первой части строки.", "error");
    return;
  }
  if (feedback) {
    showStatus(feedback, "error");
    return;
  }
  if (!check) {
    if (!$("check").hidden) {
      $("check").classList.add("ready");
      showStatus("Сравни результат с целью. Если всё верно, нажми «Проверить задание».");
    } else showStatus("Код выполнен.");
    return;
  }

  const { frontier } = courseProgress();
  state.completed.add(taskKey(activeLesson, activeExercise));
  saveState(true);
  renderProgress();
  const status = previousFrontier > frontier
    ? stages[previousFrontier]
      ? `Этап пройден! Открылся этап «${stages[previousFrontier].title}».`
      : "Все этапы курса пройдены!"
    : lessonCompleted(activeLesson) ? "Урок пройден!" : "Задание выполнено!";
  $("output").closest("section").classList.add("matched");
  showStatus(status + (nextExercise(activeLesson)?.continues === activeExercise.id ? " Твой код перейдёт в следующее задание." : ""), "success");
  const next = $("next-exercise").hidden ? $("next") : $("next-exercise");
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: "nearest" });
}

const editor = createEditor($("editor"), "", (code) => {
  state.drafts[taskKey(activeLesson, activeExercise)] = code;
  if (!activeLesson.sandbox) {
    $("check").hidden = false;
    $("next-exercise").hidden = true;
    $("next").hidden = true;
  }
  saveState();
  stopRun();
  clearResult();
});

function lessonFromHash() {
  return pages.find(({ id }) => location.hash === `#${id}`);
}

function openLesson(requested, focus = false) {
  const { passed, frontier } = courseProgress();
  const requestedStage = stageByLesson.get(requested);
  const stageLocked = isStageLocked(portalSession.role, stages.indexOf(requestedStage), frontier);
  const lessonLocked = requestedStage && isLessonLocked(portalSession.role, requested, requestedStage.lessons, passed);
  const locked = stageLocked || lessonLocked;
  const lesson = stageLocked ? entryLesson(stages[frontier], passed) : lessonLocked ? entryLesson(requestedStage, passed) : requested;
  $("lock-status").hidden = !locked;
  $("lock-status").textContent = locked
    ? stageLocked ? `Этап «${requestedStage.title}» пока закрыт. Сейчас доступен этап «${stages[frontier].title}».` : `Сначала завершите предыдущие уроки раздела. Сейчас доступен урок «${lesson.title}».`
    : "";
  if (locked || !location.hash) history.replaceState(null, "", `#${lesson.id}`);
  if (!focus || lesson !== activeLesson) selectLesson(lesson, focus);
}

const url = new URL(location.href);
const guideMode = url.searchParams.get("guide");
if (guideMode) {
  url.searchParams.delete("guide");
  history.replaceState(null, "", url);
}
openLesson(lessonFromHash() ?? pages.find(({ id }) => id === state.lesson) ?? basicLessons[0]);
$("course").hidden = false;
$("levels").hidden = false;
if (!activeLesson.sandbox) requestAnimationFrame(() => startGuide?.(guideMode === "repeat"));

window.addEventListener("hashchange", () => {
  const lesson = lessonFromHash();
  if (lesson) openLesson(lesson, true);
});

function navigateLesson(event) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("a[href]");
  const lesson = link && pages.find(({ id }) => link.hash === `#${id}`);
  if (!lesson) return;
  event.preventDefault();
  const showLesson = event.currentTarget === $("next") || event.currentTarget === $("levels")
    || (event.currentTarget === $("roadmap") && window.matchMedia("(max-width: 820px)").matches);
  if (lesson === activeLesson && !showLesson && $("lock-status").hidden) return;
  if (location.hash !== link.hash) history.pushState(null, "", link.hash);
  openLesson(lesson, showLesson);
  if (showLesson) {
    $("menu").open = false;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    document.getElementById("lesson").scrollIntoView({ block: "start", behavior });
  }
}

$("roadmap").addEventListener("click", navigateLesson);
$("levels").addEventListener("click", navigateLesson);
$("next").addEventListener("click", navigateLesson);
$("run").addEventListener("click", () => {
  if (execution) {
    stopRun();
    showStatus("Выполнение остановлено.");
  } else {
    executeCode(false);
  }
});
$("check").addEventListener("click", () => {
  if (!activeLesson.sandbox) executeCode(true);
});
$("insert-example").addEventListener("click", () => {
  if (activeExercise.independent) return;
  const sample = $("example").textContent;
  if (activeExercise.insertLine) {
    const lines = editor.code.split("\n");
    const index = Math.min(activeExercise.insertLine - 1, lines.length);
    if (lines[index]?.trim() === sample) {
      showStatus("Пример уже вставлен. Измени число повторений.");
      return;
    }
    lines.splice(index, lines[index]?.trim() === "" ? 1 : 0, sample);
    editor.insert(lines.join("\n"), { from: 0, to: editor.code.length });
  } else editor.insert(sample, { from: 0, to: editor.code.length });
  $("workspace").scrollIntoView({ block: "nearest" });
});
$("scene").addEventListener("change", () => {
  stopRun();
  clearResult();
});
$("import").addEventListener("click", () => $("file").click());
let fileRead = 0;
$("file").addEventListener("change", async () => {
  const selection = ++fileRead;
  const [file] = $("file").files;
  $("file").value = "";
  if (!file || !activeLesson.sandbox) return;
  if (!file.name.toLowerCase().endsWith(".py") || file.size > MAX_SOURCE_LENGTH * 4 + 3) {
    showStatus("Открой файл .py длиной до 15 000 символов.", "error");
    return;
  }
  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    if (selection !== fileRead || !activeLesson.sandbox) return;
    if (source.length > MAX_SOURCE_LENGTH) {
      showStatus("Код слишком длинный. В файле должно быть до 15 000 символов.", "error");
      return;
    }
    editor.insert(source.replace(/\r\n?/g, "\n"), { from: 0, to: editor.code.length });
    queueMicrotask(() => showStatus("Файл открыт. Нажми «Запустить»."));
  } catch {
    if (selection === fileRead && activeLesson.sandbox) showStatus("Сохрани файл .py в UTF-8 и открой его ещё раз.", "error");
  }
});
$("export").addEventListener("click", () => {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([editor.code], { type: "text/x-python;charset=utf-8" }));
  link.href = url;
  link.download = `${activeLesson.id}.py`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("next-exercise").addEventListener("click", () => {
  const next = nextExercise(activeLesson);
  if (next) {
    selectExercise(next);
    $("title").focus({ preventScroll: true });
    document.getElementById("lesson").scrollIntoView({ block: "start" });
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
