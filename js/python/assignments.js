import { pythonLanguage } from "../../assets/python/codemirror.js";

const targetGroups = new Set(["TupleExpression", "ArrayExpression", "ParenthesizedExpression"]);
const nestedScopes = new Set(["FunctionDefinition", "ClassDefinition", "LambdaExpression"]);

function parsePython(source) {
  // Keep the parser's offsets aligned with the editor when names contain Unicode.
  const normalized = source.replace(/[^\x00-\x7f]/gu, (character) =>
    /\p{XID_Continue}/u.test(character) ? "x".repeat(character.length) : character);
  return pythonLanguage.parser.parse(normalized);
}

export function renameVariables(source, names) {
  let result = "";
  let offset = 0;
  parsePython(source).iterate({
    enter(ref) {
      if (ref.name !== "VariableName") return;
      const replacement = names.get(source.slice(ref.from, ref.to));
      if (!replacement) return;
      result += source.slice(offset, ref.from) + replacement;
      offset = ref.to;
    },
  });
  return result + source.slice(offset);
}

export function assignmentLines(document) {
  const source = document.toString();
  const names = new Map();

  function collectTarget(node) {
    if (node.name === "VariableName") {
      const name = source.slice(node.from, node.to).normalize("NFKC");
      if (name.startsWith("__") || (!names.has(name) && names.size >= 40)) return;
      if (!names.has(name)) names.set(name, new Set());
      names.get(name).add(document.lineAt(node.from).number);
    } else if (targetGroups.has(node.name)) {
      for (let child = node.firstChild; child; child = child.nextSibling) collectTarget(child);
    }
  }

  parsePython(source).iterate({
    enter(ref) {
      if (nestedScopes.has(ref.name)) return false;
      if (ref.name !== "AssignStatement") return;
      const parts = [];
      for (let child = ref.node.firstChild; child; child = child.nextSibling) parts.push(child);
      const equals = parts.findLastIndex((child) => child.name === "AssignOp");
      for (let index = 0; index < equals; index++) collectTarget(parts[index]);
      return false;
    },
  });
  return names;
}
