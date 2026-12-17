import { portal, $, status } from "./portal/ui.js";
import { initAdmin } from "./portal/admin.js?v=6";
import { initProfile } from "./portal/profile.js?v=7";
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
      location.href = admin ? "/admin.html" : "/profile.html";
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
