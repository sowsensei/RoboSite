// This script runs in the sandboxed frame's Web Worker.
self.onmessage = async ({ data: { helper, code, mode, exercise, indexURL }, ports: [port] }) => {
  const send = port.postMessage.bind(port);
  if (mode === "course" && (exercise == null || typeof exercise !== "object" || Array.isArray(exercise))) {
    send({ type: "failure", phase: "exercise" });
    return;
  }

  let python;
  let runLesson;
  try {
    importScripts(indexURL + "pyodide.js");
    python = await loadPyodide({ indexURL });
    python.runPython(helper);
    runLesson = python.globals.get("run_lesson");
  } catch (error) {
    send({ type: "failure", phase: "load", message: String(error) });
    return;
  }

  send({ type: "ready" });
  try {
    const result = JSON.parse(runLesson(code, mode, JSON.stringify(exercise ?? null)));
    send({ type: "result", result });
  } catch (error) {
    send({ type: "failure", phase: "run", message: String(error) });
  } finally {
    runLesson.destroy();
  }
};
