import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { basicLessons } from "../js/python/basics-data.js";

const { exercises } = basicLessons.find(({ id }) => id === "text");
function check(id, source) {
  const exercise = exercises.find(item => item.id === id);
  assert.ok(exercise);
  return JSON.parse(execFileSync(process.env.PYTHON || "python", ["-B", "-c", `
import json, runpy, sys
run_lesson = runpy.run_path("js/python/trace.py")["run_lesson"]
source, exercise = json.loads(sys.stdin.buffer.read())
print(run_lesson(source, "course", json.dumps(exercise)))
`], { input: JSON.stringify([source, exercise]), encoding: "utf8" }));
}

for (const [id, source] of [
  ["clean", 'print("иСкРа".upper())'],
  ["compare-length", 'print(len("  КОД  "))\nprint(len("КОД"))\nprint("КОД".lower())'],
  ["own-title", 'print(len("  РоБоКлУб  "))\nprint("РоБоКлУб".upper())\nprint(len("РоБоКлУб"))'],
  ["own-title", 's = "  РоБоКлУб  "\nprint(len(s))\nprint(s.strip().upper())\nprint(len(s.strip()))'],
]) {
  const result = check(id, source);
  assert.equal(result.error, null);
  assert.equal(result.feedback, null);
}
assert.equal(check("compare-length", 'print(7)\nprint(4)\nprint("код")').mismatchLine, 1);
assert.equal(check("own-title", 'print(12)\nprint("РОБОКЛУБ")').mismatchLine, 2);
