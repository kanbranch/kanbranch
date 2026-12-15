// Gives every page its light or dark colors. A file of its own in index.html's head, so it runs
// before the first paint and no page flashes in the wrong colors; the server's
// Content-Security-Policy forbids inline scripts. The app stores the choice: src/settings/theme.ts.
{
  const system = window.matchMedia("(prefers-color-scheme: dark)");

  function showTheme() {
    const theme = localStorage.getItem("kanbranch-theme");
    const dark = theme === "dark" || (theme !== "light" && system.matches);
    document.documentElement.classList.toggle("dark", dark);
    // For what the browser draws: scrollbars, select menus, the page before its styles load.
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }

  showTheme();
  system.addEventListener("change", showTheme);
  window.addEventListener("storage", showTheme);
}
