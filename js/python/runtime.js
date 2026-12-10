const INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
const RUNTIME_URL = new URL(import.meta.url);

export function explainPythonError({ type, message }) {
  if (type === "LessonLimit" || type === "DeliveryError" || type === "RobotBlocked") return message;
  if (type === "TabError") return "В отступах смешаны пробелы и табуляция. Выровняй строки блока пробелами.";
  if (type === "IndentationError") {
    if (message.includes("expected an indented block")) return "После строки с двоеточием начни блок на один уровень правее. Добавь пробелы перед командой.";
    if (message.includes("unexpected indent")) return "Лишний отступ в начале строки. Если команда стоит после блока, выровняй её с if, for или while.";
    return "Проверь начало строки. Команды одного блока должны начинаться на одном уровне.";
  }
  if (type === "NameError") {
    const name = message.match(/name '([^']+)'/)?.[1] ?? "";
    if (name.toLowerCase() === "print") return "Команда print пишется строчными буквами.";
    if (/[а-яё]/i.test(name) && /[a-z]/i.test(name)) return "Проверь, не смешались ли русские и латинские буквы в имени.";
    return name ? `Python не знает имя «${name}». Проверь написание и присваивание.` : "Проверь написание имён переменных.";
  }
  if (type === "SyntaxError") {
    if (message.includes("unterminated string") || message.includes("invalid character")) return "Проверь кавычки вокруг текста. Используй обычные одинарные или двойные кавычки.";
    if (message.includes("never closed") || message.includes("unmatched")) return "Проверь, что у каждой открытой скобки есть закрывающая.";
    return "Проверь написание команды, скобки и кавычки.";
  }
  if (type === "IndexError") return "Такой ячейки нет. Проверь индекс. Счёт начинается с нуля.";
  if (type === "TypeError") return "Проверь типы значений. Числа и текст ведут себя по-разному.";
  if (type === "EOFError") return "В этих заданиях ввод с клавиатуры не используется.";
  if (type === "ZeroDivisionError") return "На ноль делить нельзя.";
  return "Программа остановилась из-за ошибки. Подробности в сообщении Python.";
}

function frameRunner() {
  window.addEventListener("message", function start(event) {
    if (event.source !== window.parent || event.ports.length !== 1) return;
    window.removeEventListener("message", start);
    const { workerSource, ...request } = event.data;
    const [port] = event.ports;
    const workerURL = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
    try {
      const worker = new Worker(workerURL);
      worker.postMessage(request, [port]);
    } catch (error) {
      port.postMessage({ type: "failure", phase: "load", message: String(error) });
    } finally {
      URL.revokeObjectURL(workerURL);
    }
  });
}

let sources;
function loadSources() {
  if (!sources) {
    sources = Promise.all(["worker.js", "trace.py"].map(async (file) => {
      const url = new URL(file, RUNTIME_URL);
      url.search = RUNTIME_URL.search;
      const response = await fetch(url, { cache: "no-cache" });
      if (!response.ok) throw new Error(`Не удалось загрузить ${file}.`);
      return response.text();
    })).catch((error) => {
      sources = undefined;
      throw error;
    });
  }
  return sources;
}

export function runPython(code, mode, onReady, exercise) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Среда выполнения Python";
  frame.setAttribute("sandbox", "allow-scripts");
  frame.srcdoc = `<!doctype html>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy"
          content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' ${INDEX_URL}; worker-src blob:; connect-src ${INDEX_URL}">
    <script>(${frameRunner.toString()})();</script>`;

  const channel = new MessageChannel();
  let finish;
  let timeout;
  let running = true;
  let ready = false;
  const result = new Promise((resolve) => {
    finish = (response) => {
      if (!running) return;
      running = false;
      clearTimeout(timeout);
      channel.port1.close();
      frame.remove();
      resolve(response);
    };

    timeout = setTimeout(() => finish({ type: "failure", phase: "load" }), 35000);
    channel.port1.onmessage = ({ data }) => {
      if (data.type === "ready") {
        if (ready) return;
        ready = true;
        clearTimeout(timeout);
        timeout = setTimeout(() => finish({ type: "failure", phase: "timeout" }), 5000);
        onReady();
      } else {
        finish(data);
      }
    };
    frame.addEventListener("load", async () => {
      try {
        const [workerSource, helper] = await loadSources();
        if (running) {
          frame.contentWindow.postMessage({ workerSource, helper, code, mode, exercise, indexURL: INDEX_URL }, "*", [channel.port2]);
        }
      } catch (error) {
        finish({ type: "failure", phase: "load", message: String(error) });
      }
    }, { once: true });
    document.body.append(frame);
  });
  return { result, stop: () => finish({ type: "stopped" }) };
}
