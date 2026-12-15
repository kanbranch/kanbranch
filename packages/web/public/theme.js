// Gives every page its light or dark colors and its glass. A file of its own in index.html's head,
// so it runs before the first paint and no page flashes in the wrong look; the server's
// Content-Security-Policy forbids inline scripts. The app stores the choices: theme.ts and glass.ts
// in src/settings.
{
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const page = document.documentElement;
  // The color tokens a custom theme put on the page.
  let customTokens = {};

  function showTheme() {
    const theme = localStorage.getItem("kanbranch-theme");
    const custom =
      theme === "custom" ? JSON.parse(localStorage.getItem("kanbranch-custom-theme")) : null;
    const dark = custom?.dark ?? (theme === "dark" || (theme !== "light" && system.matches));
    page.classList.toggle("dark", dark);
    // For what the browser draws: scrollbars, select menus, the page before its styles load.
    page.style.colorScheme = dark ? "dark" : "light";
    for (const token of Object.keys(customTokens)) {
      page.style.removeProperty(token);
    }
    customTokens = custom?.tokens ?? {};
    for (const [token, color] of Object.entries(customTokens)) {
      page.style.setProperty(token, color);
    }
  }

  function showGlass() {
    page.toggleAttribute("data-glass-off", localStorage.getItem("kanbranch-glass") === "off");
    const blur = localStorage.getItem("kanbranch-glass-blur");
    // Without a choice, the blur is the one in index.css.
    page.style.setProperty("--glass-blur", blur === null ? "" : `${blur}px`);
  }

  function show() {
    showTheme();
    showGlass();
  }

  show();
  system.addEventListener("change", showTheme);
  window.addEventListener("storage", show);
}
