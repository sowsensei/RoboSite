import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { stages, sandboxLesson } from "../js/python/stages.js";

const output = new URL("../server/python-lessons.json", import.meta.url);
function unique(items) {
  const ids = items.map((item) => item.id);
  assert(ids.length && ids.every((id) => typeof id === "string" && id && !id.includes(":")));
  assert.equal(new Set(ids).size, ids.length, "Повторяются ID: " + ids.join(", "));
}
unique(stages);
const lessons = stages.flatMap((stage) => stage.lessons);
unique([...lessons, sandboxLesson]);
function describe({ id, title, exercises }) {
  unique(exercises);
  return { id, title, exercises: exercises.map((task) => task.id) };
}
const result = {
  groups: stages.map(({ id, title, tokens, lessons }) => {
    unique(lessons);
    assert(Number.isInteger(tokens) && tokens >= 0);
    return { id, title, lesson_ids: lessons.map((l) => l.id), reward: { id: "python-stage:" + id, tokens } };
  }),
  lessons: lessons.map(describe),
  sandbox: describe(sandboxLesson),
};
if (process.argv.includes("--check")) {
  assert.deepEqual(
    JSON.parse(readFileSync(output, "utf8")),
    result,
    "Запустите node scripts/build-course.mjs",
  );
} else {
  writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
}
