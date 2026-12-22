// Applies the saved theme before the app loads, so pages don't flash white in dark mode.
(function () {
  var t = localStorage.getItem("folio-theme") || "system";
  var dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark) document.documentElement.classList.add("dark");
})();
