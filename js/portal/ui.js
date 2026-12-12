const portal = window.RoboPortal;
const $ = function (id) {
  return document.getElementById(id);
};
function tokenBadge(text) {
  var badge = document.createElement("span");
  badge.className = "achievement-token";
  var image = document.createElement("img");
  image.src = "/assets/img/token.png";
  image.alt = "";
  badge.append(image, document.createTextNode(text));
  return badge;
}
function status(form, message) {
  form.querySelector(".portal-status").textContent = message;
}
function request(path) {
  return fetch(path, { cache: "no-store" }).then(function (r) {
    if (!r.ok) throw new Error("Не удалось загрузить данные.");
    return r.json();
  });
}
function button(label, action) {
  var b = document.createElement("button");
  b.type = "button";
  b.className = "portal-secondary";
  b.textContent = label;
  b.addEventListener("click", action);
  return b;
}
export { portal, $, tokenBadge, status, request, button };
