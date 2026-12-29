export const lessons = {
  geometry: "Geometry Dash",
  flappy: "Flappy Bird",
  arkanoid: "Arkanoid",
  labyrinth: "Лабиринт",
  basketball: "Баскетбол",
  lava: "Пол — это лава!",
  atelier: "Искра с нуля",
  own: "Моя игра",
};
export const labels = {
  draft: "В работе",
  submitted: "На проверке",
  accepted: "Проверено",
  returned: "На доработку",
};
export const params = new URLSearchParams(location.search);
export const $ = (id) => document.getElementById(id);
export const date = (time) =>
  new Date(time * 1000).toLocaleString("ru", { dateStyle: "short", timeStyle: "short" });
export const session = await fetch("/api/session").then((r) => r.json());
export const teacher = session.role === "admin";
export const owner = teacher ? params.get("owner") || "" : session.user?.id;
export const folder =
  "/lessons/scratch/projects.html" + (teacher && owner ? "?owner=" + encodeURIComponent(owner) : "");

export async function api(data = {}, post = false) {
  const res = await fetch(
    "/api/scratch" + (post ? "" : "?" + new URLSearchParams(data)),
    post
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await res.json();
  if (!res.ok) throw new Error(result.error);
  return result;
}
export function el(tag, text, parent, attrs = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node, attrs);
  parent.append(node);
  return node;
}
export function button(text, parent, fn) {
  return el("button", text, parent, {
    onclick: async function () {
      this.disabled = true;
      try {
        await fn();
      } catch (e) {
        alert(e.message);
      } finally {
        this.disabled = false;
      }
    },
  });
}
export function encode(blob) {
  if (blob.size > 16777216) throw new Error("Проект больше 16 МБ. Скачайте его на компьютер.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export function download(file, title) {
  const a = document.createElement("a");
  a.href = "data:application/octet-stream;base64," + file;
  a.download = title + ".sb3";
  a.click();
}
export const editor = (id) => "/lessons/scratch/editor.html?id=" + id;

// Keep the other tab alive. Navigating it again would reset the video or the VM.
export function pairTabs(lesson, current, link, prepare) {
  const prefix = "robo-" + (session.user?.id || session.role) + "-" + lesson + "-";
  if (current !== "catalog") window.name = prefix + current;
  link.target = prefix + (current === "video" ? "project" : "video");
  link.title = "Открыть в отдельной вкладке";
  link.onclick = async (event) => {
    event.preventDefault();
    let tab = window.open("", link.target);
    if (!tab) {
      alert("Разрешите открывать вкладки для этого сайта.");
      return;
    }
    try {
      if (tab.location.href === link.href && !prepare) {
        tab.focus();
        return;
      }
      if (tab.location.href !== "about:blank") tab = window.open("", "_blank");
    } catch {
      tab = window.open("", "_blank");
    }
    if (!tab) return;
    try {
      if (prepare) await prepare();
      tab.location.replace(link.href);
      tab.focus();
    } catch (error) {
      tab.close();
      alert(error.message);
    }
  };
}
export async function create(options) {
  const { id } = await api({ action: "create", owner, ...options }, true);
  location.href = editor(id);
}
