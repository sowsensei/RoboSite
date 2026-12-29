import { editorTour } from "./editor-tour.js";
import {
  api,
  teacher,
  session,
  labels,
  lessons,
  el,
  button,
  $,
  params,
  date,
  encode,
  download,
  pairTabs,
} from "./workspace.js";

const id = params.get("id");
const bar = $("bar");
const status = (text) => ($("status").textContent = text);
const key = "scratch:" + session.user?.id + ":" + id;
const query = { id, action: "file" };

function localDraft(method, value) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("robo-scratch", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("drafts");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      const result = method === "put" ? store.put(value, key) : store[method](key);
      tx.oncomplete = () => {
        db.close();
        resolve(result.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
function video(lesson) {
  const n = Object.keys(lessons).indexOf(lesson);
  const box = $("movie"),
    player = box.querySelector("video");
  const lava = lesson === "lava" || lesson === "atelier";
  const twoParts = ["arkanoid", "labyrinth", "basketball"].includes(lesson);
  const storage = key + (lava ? ":lava-full" : ":video");
  let part = twoParts && localStorage.getItem(storage + ":part") === "2" ? "2" : "1";
  const positionKey = () => twoParts ? storage + ":" + lesson + ":" + part : storage;
  const lessonUrl = lava ? "../lesson-6.html" : "../lesson-" + (n + 1) + ".html";
  const link = el("a", "▶ Видеоурок ↗", bar, { href: lessonUrl, id: "lesson" });
  pairTabs(lesson, "project", link);
  button("Видео поверх", bar, () => {
    if (!player.src) {
      player.src = lava ? "/assets/video/lava.mp4" : twoParts
        ? "/assets/video/" + lesson + "-" + part + ".mp4"
        : "/assets/video/" + ["geometry-iskra", "scratch-flight"][n] + ".mp4";
      player.currentTime = Number(localStorage.getItem(positionKey())) || 0;
      player.ontimeupdate = () => {
        if (player.readyState) localStorage.setItem(positionKey(), player.currentTime);
      };
      fetch(lessonUrl)
        .then((r) => r.text())
        .then((html) => {
          const doc = new DOMParser().parseFromString(html, "text/html");
          const chapters = doc.querySelectorAll("button[data-time]");
          if (!chapters.length) return;
          const select = el("select", "", box, { ariaLabel: "Главы урока" });
          el("option", "Перейти к главе…", select, { value: "" });
          const groups = new Map();
          for (const chapter of chapters) {
            const group = chapter.closest("[data-part]");
            if (group && !groups.has(group))
              groups.set(group, el("optgroup", "", select, {
                label: doc.getElementById(group.getAttribute("aria-labelledby")).textContent,
              }));
            const option = el("option", chapter.textContent.trim(), groups.get(group) || select, {
              value: chapter.dataset.time,
            });
            if (group) Object.assign(option.dataset, group.dataset);
          }
          select.onchange = () => {
            if (select.value) {
              const target = select.selectedOptions[0].dataset;
              if (target.part && target.part !== part) {
                part = target.part;
                localStorage.setItem(storage + ":part", part);
                player.src = target.video;
              }
              player.currentTime = Number(select.value);
              select.selectedIndex = 0;
              player.play().catch(() => {});
            }
          };
        })
        .catch(() => {});
    }
    box.hidden = false;
  }).id = "video-overlay";
  $("close").onclick = () => {
    player.pause();
    box.hidden = true;
  };
  const handle = $("handle");
  handle.onpointerdown = (e) => {
    if (e.target !== handle) return;
    const dx = e.clientX - box.offsetLeft,
      dy = e.clientY - box.offsetTop;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (e) => {
      box.style.inset =
        Math.max(0, Math.min(innerHeight - box.offsetHeight, e.clientY - dy)) +
        "px auto auto " +
        Math.max(0, Math.min(innerWidth - box.offsetWidth, e.clientX - dx)) +
        "px";
    };
    handle.onlostpointercapture = () => (handle.onpointermove = null);
  };
}

async function start() {
  const p = await api({ id });
  const readonly = teacher || p.archived || p.state === "submitted";
  $("title").textContent = lessons[p.lesson] || p.title;
  document.title = "Проект · " + p.title;
  if (teacher) $("back").textContent = "← Работы";
  if (teacher) $("back").href = "../projects.html?owner=" + encodeURIComponent(p.owner);
  const saved = await api(query);
  if (saved.revision !== p.revision) throw new Error("Проект изменился. Обновите страницу.");
  let draft = readonly ? null : await localDraft("get").catch(() => null);
  if (
    draft &&
    (draft.revision !== p.revision || !confirm("Восстановить несохранённые изменения с этого компьютера?"))
  ) {
    if (confirm("Скачать локальную копию перед открытием серверной версии?")) download(draft.file, p.title);
    draft = null;
  }
  const state = new GUI.EditorState({ locale: "ru" });
  GUI.setAppElement($("gui"));
  // Scratch's own dirty flag is never cleared by a successful RoboSite save.
  // Only the portal's beforeunload handler below knows when the server has acknowledged it.
  GUI.createStandaloneRoot(state, $("gui")).render({
    canEditTitle: false,
    canSave: false,
    noBeforeUnloadHandler: true,
  });
  const vm = state.store.getState().scratchGui.vm;
  await new Promise((resolve) => {
    vm.runtime.once("PROJECT_LOADED", resolve);
    state.dispatch(GUI.setProjectId("0"));
  });
  const file = draft?.file || saved.file;
  if (file) {
    await vm.loadProject(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)).buffer);
    vm.emitWorkspaceUpdate();
  }
  let dirty = Boolean(draft),
    saving = null,
    changes = 0;
  const mutate = (action, extra = {}) => api({ id, revision: p.revision, action, ...extra }, true);
  function preview() {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(""), 1200);
      vm.renderer.requestSnapshot((url) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 240;
          canvas.height = 180;
          canvas.getContext("2d").drawImage(img, 0, 0, 240, 180);
          clearTimeout(timer);
          resolve(canvas.toDataURL("image/jpeg", 0.72));
        };
        img.src = url;
      });
      vm.renderer.draw();
    });
  }
  async function write(manual) {
    const stamp = changes;
    status("Сохраняем…");
    const file = await encode(await vm.saveProjectSb3());
    const local = await localDraft("put", { revision: p.revision, file }).then(
      () => true,
      () => false,
    );
    try {
      const result = await mutate("save", { file, preview: await preview(), manual });
      p.revision = result.revision;
      dirty = stamp !== changes;
      await localDraft("delete").catch(() => {});
      status(dirty ? "Есть изменения" : "Сохранено · " + new Date().toLocaleTimeString("ru"));
    } catch (e) {
      status(
        (local ? "Копия на этом ПК. " : "Ошибка сохранения. ") +
          (navigator.onLine ? e.message : "Нет интернета"),
      );
      throw e;
    }
  }
  async function save(manual = false) {
    if (saving) await saving;
    if (!dirty && !manual) return;
    saving = write(manual).finally(() => {
      saving = null;
    });
    return saving;
  }
  const auto = () => {
    if (dirty && !saving)
      save().catch((e) => {
        if ($("status").textContent === "Сохраняем…") status(e.message);
      });
  };
  status(readonly ? "Просмотр · изменения не сохраняются" : draft ? "Восстановлена копия" : labels[p.state]);
  if (!readonly) {
    const changed = () => {
      changes++;
      dirty = true;
      status("Есть изменения");
    };
    vm.on("PROJECT_CHANGED", changed);
    vm.runtime.on("PROJECT_LOADED", changed);
    setInterval(auto, 15000);
    window.addEventListener("online", auto);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) auto();
    });
    window.addEventListener("beforeunload", (e) => {
      if (dirty || saving) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
    const saveButton = button("Сохранить", bar, () => save(true));
    saveButton.id = "save-game";
    saveButton.className = "primary";
    button("Сдать работу", bar, async () => {
      if (!confirm("Передать проект преподавателю на проверку?")) return;
      await save(true);
      if (dirty) throw new Error("Проект изменился. Повторите сдачу.");
      await mutate("submit");
      location.reload();
    }).id = "submit-game";
  }
  if (teacher && !p.archived) {
    button("Записать правки", bar, async () => {
      if (
        !confirm(
          "Заменить проект ученика текущим состоянием и вернуть в работу? Предыдущая версия останется в истории.",
        )
      )
        return;
      await mutate("template", { file: await encode(await vm.saveProjectSb3()), preview: await preview() });
      location.reload();
    });
    status("Просмотр · без автосохранения");
  }
  if (!p.archived && p.state === "submitted") {
    if (teacher) {
      for (const [action, label] of [
        ["accepted", "Засчитать"],
        ["returned", "На доработку"],
      ]) {
        button(label, bar, async () => {
          const note = prompt("Комментарий ученику", "");
          if (note === null) return;
          await mutate(action, { note });
          location.reload();
        });
      }
    } else
      button("Отозвать работу", bar, async () => {
        await mutate("withdraw");
        location.reload();
      }).id = "withdraw-game";
  }
  if (p.note) button("Комментарий", bar, () => alert(p.note)).id = "teacher-note";
  if (p.lesson === "own") {
    const assignment = el("a", "Задание ↗", bar, { href: "../tasks.html", id: "assignment" });
    pairTabs(p.lesson, "project", assignment);
  } else if (p.lesson) video(p.lesson);
  if (!readonly) {
    const link = $("back");
    link.onclick = async (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      try {
        await save();
        if (!dirty) location.href = link.href;
      } catch (e) {
        alert("Не удалось сохранить. Скачайте копию .sb3 перед выходом.");
      }
    };
  }
  button("История", bar, async () => {
    const list = $("versions");
    const { history } = await api({ id });
    list.textContent = history.length ? "" : "Сохранений пока нет.";
    history.forEach(({ version, created }, i) => {
      const row = el("div", date(created) + (i ? "" : " · текущая"), list);
      button("Скачать", row, async () => download((await api({ ...query, version })).file, p.title));
      if (i && !p.archived && (teacher || !readonly))
        button("Восстановить", row, async () => {
          if (!confirm("Открыть эту версию вместо текущей?")) return;
          if (!readonly) await save();
          await mutate("restore", { version });
          location.reload();
        });
    });
    $("history").showModal();
  }).id = "game-history";
  button("↓ .sb3", bar, async () => {
    const url = URL.createObjectURL(await vm.saveProjectSb3());
    const a = document.createElement("a");
    a.href = url;
    a.download = p.title + ".sb3";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }).id = "download-game";
  el("a", "AGPL", bar, { href: "LICENSE.txt", target: "_blank" });
  el("a", "Исходники", bar, {
    href: "https://registry.npmjs.org/@scratch/scratch-gui/-/scratch-gui-16.1.0.tgz",
    target: "_blank",
  });
  if (!teacher) editorTour(p.tour_seen, readonly);
}
start().catch((e) => {
  console.error(e);
  status("Не удалось открыть проект. " + e.message);
});
