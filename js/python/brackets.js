import { pythonLanguage } from "../../assets/python/codemirror.js";

const pairs = new Map([["(", ")"], ["[", "]"], ["{", "}"]]);
const colorCount = 4;

export function pythonBrackets(source) {
  const pending = [];
  const marks = [];
  pythonLanguage.parser.parse(source).iterate({
    enter({ name, from, to }) {
      if (to - from !== 1) return;
      const close = pairs.get(name);
      if (close) {
        marks.push({ from, className: `python-bracket-${pending.length % colorCount}` });
        pending.push(close);
      } else if (pending.at(-1) === name) {
        pending.pop();
        marks.push({ from, className: `python-bracket-${pending.length % colorCount}` });
      }
    },
  });
  return marks;
}
