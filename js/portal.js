import { portal, $, status } from "./portal/ui.js";
import { initAdmin } from "./portal/admin.js?v=11";
import { initProfile } from "./portal/profile.js?v=13";

function lessonDestination() {
  const next = new URLSearchParams(location.search).get("next");
  if (!next?.startsWith("/lessons/")) return null;
  const url = new URL(next, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith("/lessons/")) return null;
  if (!url.pathname.endsWith("/") && !url.pathname.endsWith(".html")) return null;
  // The browser carries the original fragment through the login redirect.
  if (location.hash) url.hash = location.hash;
  return url.href;
}

const teacherLink = $("teacher-login");
if (teacherLink && lessonDestination()) {
  teacherLink.href = "/admin.html" + location.search + location.hash;
}

function login(form, admin) {
  const code = $(admin ? "admin-code" : "student-access-code");
  if (!admin) {
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) form.reset();
    });
  }
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    status(form, "");
    try {
      await portal.session();
      await portal.post("/api/login", { code: code.value, admin: admin });
      if (!admin) form.reset();
      location.replace(lessonDestination() ?? (admin ? "/admin.html" : "/profile.html"));
    } catch (error) {
      status(form, error.message);
    }
  });
}
if ($("login-form")) login($("login-form"), false);
if ($("admin-login-form")) login($("admin-login-form"), true);
if ($("logout"))
  $("logout").addEventListener("click", async function () {
    try {
      await portal.post("/api/logout", {});
      location.href = "/index.html";
    } catch (error) {
      alert(error.message);
    }
  });
portal
  .session()
  .then(function (session) {
    if ($("admin-area") && session.role === "admin") initAdmin();
    if ($("profile-form")) initProfile(session);
  })
  .catch(function () {
    var form = $("login-form") || $("admin-login-form");
    if (form) status(form, "Сервер профилей недоступен. Запустите сайт через сервер портала.");
  });
