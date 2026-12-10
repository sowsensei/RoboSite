import {
  basicSetup, Decoration, EditorState, EditorView, HighlightStyle, python,
  StateEffect, StateField, syntaxHighlighting, tags,
} from "../../assets/python/codemirror.js";
import { assignmentLines } from "./assignments.js";
import { pythonBrackets } from "./brackets.js";

const markLines = StateEffect.define();
const markedLines = StateField.define({
  create: () => Decoration.none,
  update(marks, transaction) {
    if (transaction.docChanged) marks = Decoration.none;
    for (const effect of transaction.effects) {
      if (!effect.is(markLines)) continue;
      const { lines, active, creation, error } = effect.value;
      marks = Decoration.set(lines
        .filter((line) => line >= 1 && line <= transaction.state.doc.lines)
        .map((line) => {
          const classes = ["cm-course-line"];
          if (line === active) classes.push("cm-course-line-active");
          if (line === creation) classes.push("cm-course-line-creation");
          if (line === error) classes.push("cm-course-line-error");
          return Decoration.line({ class: classes.join(" ") }).range(transaction.state.doc.line(line).from);
        }), true);
    }
    return marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const theme = EditorView.theme({
  "&": { color: "#e7eefb", backgroundColor: "#101a2b" },
  ".cm-content": { caretColor: "#fff" },
  ".cm-gutters": { color: "#9baccc", backgroundColor: "#16233a", borderRight: "1px solid #293c58" },
  ".cm-activeLineGutter": { color: "#fff", backgroundColor: "#314158", fontWeight: "700" },
  ".cm-cursor": { borderLeftColor: "#fff", borderLeftWidth: "2px" },
  ".python-bracket-0": { color: "#8cc7ff", fontWeight: "700" },
  ".python-bracket-1": { color: "#ffd181", fontWeight: "700" },
  ".python-bracket-2": { color: "#f4a8e8", fontWeight: "700" },
  ".python-bracket-3": { color: "#8ee4bb", fontWeight: "700" },
}, { dark: true });

function bracketDecorations(doc) {
  return Decoration.set(pythonBrackets(doc.toString()).map(({ from, className }) =>
    Decoration.mark({ class: className }).range(from, from + 1)));
}

const coloredBrackets = StateField.define({
  create: (state) => bracketDecorations(state.doc),
  update: (marks, transaction) => transaction.docChanged ? bracketDecorations(transaction.newDoc) : marks,
  provide: (field) => EditorView.decorations.from(field),
});

const highlighting = HighlightStyle.define([
  { tag: tags.string, color: "#b1df8d" },
  { tag: [tags.number, tags.bool, tags.null], color: "#ffd285" },
  { tag: [tags.keyword, tags.operatorKeyword], color: "#d8b8fb" },
  { tag: [tags.function(tags.variableName), tags.standard(tags.variableName)], color: "#a8ceff" },
  { tag: tags.comment, color: "#a2b3cd", fontStyle: "italic" },
]);

export function createEditor(parent, initialCode, onEdit, onLine) {
  const extensions = [
    basicSetup,
    python(),
    theme,
    syntaxHighlighting(highlighting),
    markedLines,
    coloredBrackets,
    EditorView.contentAttributes.of({ "aria-label": "Код Python", spellcheck: "false", autocapitalize: "off" }),
    EditorView.updateListener.of((update) => {
      if (!update.selectionSet && !update.docChanged) return;
      queueMicrotask(() => {
        if (update.docChanged) onEdit(update.state.doc.toString());
        onLine?.(update.state.doc.lineAt(update.state.selection.main.head).number);
      });
    }),
  ];
  const view = new EditorView({ doc: initialCode, parent, extensions });
  return {
    get code() { return view.state.doc.toString(); },
    get assignments() { return assignmentLines(view.state.doc); },
    replace(code) {
      view.setState(EditorState.create({ doc: code, extensions }));
    },
    mark(lines, active, creation, error) {
      view.dispatch({ effects: markLines.of({ lines: [...new Set(lines)], active, creation, error }) });
    },
    insert(text, range) {
      const { from, to } = range ?? view.state.selection.main;
      const paired = !range && (text === "()" || text === '""' || text === "[]" || text === "{}");
      const selection = view.state.sliceDoc(from, to);
      const insert = paired ? text[0] + selection + text[1] : text;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: paired ? from + 1 + selection.length : from + insert.length },
        userEvent: "input.paste",
      });
      view.focus();
    },
  };
}
