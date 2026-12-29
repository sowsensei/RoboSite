(() => {
  const key = "robosite-theme";
  const root = document.documentElement;
  function setTheme(theme) {
    root.dataset.bsTheme = theme === "dark" ? "dark" : "light";
  }
  function restore() {
    try { setTheme(localStorage.getItem(key)); }
    catch { setTheme(root.dataset.bsTheme); }
  }
  restore();
  window.addEventListener("pageshow", restore);
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".theme-toggle")) return;
    const next = root.dataset.bsTheme === "dark" ? "light" : "dark";
    setTheme(next);
    try { localStorage.setItem(key, next); }
    catch { /* The switch still works when storage is disabled. */ }
  });
})();
