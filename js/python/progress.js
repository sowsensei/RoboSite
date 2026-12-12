export const MAX_SOURCE_LENGTH = 15000;

// One request at a time. Only acknowledge the exact text that was sent.
export function createProgressSaver(state, saved, status, replaceEditor) {
  const acknowledged = { ...saved?.drafts };
  const versions = { ...saved?.versions };
  const conflicts = new Map();
  let pending = false;
  let sending = false;
  let timer;
  let delay = 1000;

  function showConflict(key, remote) {
    const panel = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = "Две версии задания " + key + ". Выберите код для сохранения.";
    panel.append(title);
    panel.open = true;
    for (const local of [true, false]) {
      const code = document.createElement("pre");
      code.textContent = local ? state.drafts[key] : remote.code;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = local ? "Оставить мой код" : "Загрузить код из профиля";
      button.onclick = () => {
        versions[key] = remote.version;
        acknowledged[key] = remote.code;
        if (!local) {
          state.drafts[key] = remote.code;
          replaceEditor(key, remote.code);
        }
        conflicts.delete(key);
        panel.remove();
        schedule(true);
      };
      panel.append(code, button);
      if (local) conflicts.set(key, code);
    }
    status.after(panel);
  }

  async function flush() {
    clearTimeout(timer);
    if (sending || !pending) return;
    sending = true;
    pending = false;
    const drafts = {};
    const expected = {};
    let tooLong = false;
    for (const [key, code] of Object.entries(state.drafts)) {
      if (conflicts.has(key) || code === acknowledged[key]) continue;
      if (code.length > MAX_SOURCE_LENGTH) {
        tooLong = true;
        continue;
      }
      drafts[key] = code;
      expected[key] = versions[key] ?? 0;
    }
    const payload = {
      lesson: state.lesson,
      exercise: state.exercise,
      completed: [...state.completed],
      drafts,
    };
    const body = { kind: "python", payload, versions: expected };
    try {
      const keepalive = new Blob([JSON.stringify(body)]).size < 64000;
      const result = await window.RoboPortal.post("/api/progress", body, keepalive);
      for (const [key, version] of Object.entries(result.versions)) {
        versions[key] = version;
        acknowledged[key] = drafts[key];
      }
      for (const [key, remote] of Object.entries(result.conflicts)) {
        showConflict(key, remote);
      }
      delay = 1000;
      sending = false;
      if (pending) return flush();
      status.textContent = tooLong
        ? "Черновик длиннее 15 000 символов не сохранён."
        : conflicts.size
          ? "Выберите версию черновика ниже."
          : "Код и прогресс сохранены в профиле.";
    } catch (error) {
      sending = false;
      pending = true;
      if (error.status && error.status < 500) {
        status.textContent = "Не сохранено. " + error.message;
        return;
      }
      status.textContent = "Нет связи с сервером. Повторяем сохранение…";
      timer = setTimeout(flush, delay);
      delay = Math.min(delay * 2, 30000);
    }
  }

  function schedule(immediate = false) {
    for (const [key, preview] of conflicts) preview.textContent = state.drafts[key];
    pending = true;
    status.textContent = "Сохраняем…";
    clearTimeout(timer);
    if (immediate) return flush();
    timer = setTimeout(flush, 400);
  }
  window.addEventListener("online", flush);
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  window.addEventListener("beforeunload", (event) => {
    if (
      pending ||
      sending ||
      conflicts.size ||
      Object.entries(state.drafts).some(([k, v]) => v !== acknowledged[k])
    ) {
      flush();
      event.preventDefault();
      event.returnValue = true;
    }
  });
  return schedule;
}
