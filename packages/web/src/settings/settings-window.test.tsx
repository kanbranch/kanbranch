import { KANBRANCH_VERSION } from "@kanbranch/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import themeScript from "../../public/theme.js?raw";
import styles from "../index.css?raw";
import { customTheme, DEFAULT_THEME_COLOR } from "./custom-theme";
import { GLASS_BLUR } from "./glass";
import { refreshCustomTheme } from "./theme";

/** The device's setting, which tests change with `set`. */
class SystemTheme extends EventTarget {
  matches = false;

  set(dark: boolean): void {
    this.matches = dark;
    this.dispatchEvent(new Event("change"));
  }
}

/** Runs the script of index.html's head, as loading a page does. */
function loadPage(): void {
  new Function(themeScript)();
}

function shownTheme(): string {
  const { classList, style } = document.documentElement;
  expect(style.colorScheme).toBe(classList.contains("dark") ? "dark" : "light");
  return style.colorScheme;
}

/** A color token a custom theme put on the page, or nothing when index.css gives it. */
function shownToken(token: `--${string}`): string {
  return document.documentElement.style.getPropertyValue(token);
}

/** Whether pages have glass, and its blur when one was chosen. */
function shownGlass(): { on: boolean; blur: string } {
  const page = document.documentElement;
  return {
    on: !page.hasAttribute("data-glass-off"),
    blur: page.style.getPropertyValue("--glass-blur"),
  };
}

function apiWithWorkspace(): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/members", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
}

/** Opens the window from the account menu on `tab`, and returns the window. */
async function openWindow(tab: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "Ada" }));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  const settings = await screen.findByRole("dialog", { name: "Settings" });
  fireEvent.click(within(settings).getByRole("tab", { name: tab }));
  return settings;
}

/** Opens the window on its Appearance tab, and finds its theme dropdown. */
async function openSettings(): Promise<HTMLElement> {
  const settings = await openWindow("Appearance");
  return within(settings).findByRole("combobox", { name: "Theme" });
}

/** The slider, whose thumb stays hidden in jsdom, which can't measure where it goes. */
function blurSlider(): HTMLInputElement {
  const slider = screen.getByRole("group", { name: "Glass blur" });
  return within(slider).getByRole("slider", { hidden: true });
}

async function choose(select: HTMLElement, theme: string): Promise<void> {
  fireEvent.click(select);
  const option = await screen.findByRole("option", { name: theme });
  // The menu takes a click only when it also began on the option.
  fireEvent.pointerDown(option);
  fireEvent.click(option);
  expect(await within(select).findByText(theme)).toBeDefined();
}

describe("SettingsWindow", () => {
  let system: SystemTheme;

  beforeEach(() => {
    system = new SystemTheme();
    const matchMedia = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((media) =>
      media.includes("prefers-color-scheme")
        ? (system as unknown as MediaQueryList)
        : matchMedia(media),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.removeAttribute("style");
  });

  it("follows the device until a theme is chosen", async () => {
    system.set(true);
    loadPage();
    expect(shownTheme()).toBe("dark");

    renderApp("/", fakeApi());
    expect(within(await openSettings()).getByText("System")).toBeDefined();
    system.set(false);
    expect(shownTheme()).toBe("light");
  });

  it("changes the theme at once and keeps it on the next visit", async () => {
    loadPage();
    renderApp("/", fakeApi());
    const select = await openSettings();

    await choose(select, "Dark");
    expect(shownTheme()).toBe("dark");

    document.documentElement.className = "";
    loadPage();
    expect(shownTheme()).toBe("dark");

    system.set(true);
    await choose(select, "Light");
    expect(shownTheme()).toBe("light");
    await choose(select, "System");
    expect(shownTheme()).toBe("dark");
  });

  it("takes on a theme chosen in another tab", async () => {
    loadPage();
    renderApp("/", fakeApi());
    const select = await openSettings();

    localStorage.setItem("kanbranch-theme", "dark");
    window.dispatchEvent(new StorageEvent("storage", { key: "kanbranch-theme" }));

    expect(shownTheme()).toBe("dark");
    expect(await within(select).findByText("Dark")).toBeDefined();
  });

  it("makes a custom theme from an offered color and keeps it on the next visit", async () => {
    loadPage();
    renderApp("/", fakeApi());
    const select = await openSettings();
    expect(screen.queryByRole("radiogroup", { name: "Theme color" })).toBeNull();

    await choose(select, "Custom");
    expect(shownTheme()).toBe("dark");
    expect(shownToken("--background")).toBe(DEFAULT_THEME_COLOR);
    expect(screen.getByRole("radio", { name: "Midnight" }).ariaChecked).toBe("true");

    fireEvent.click(screen.getByRole("radio", { name: "Sand" }));
    expect(shownTheme()).toBe("light");
    expect(shownToken("--background")).toBe("#f0e4cc");
    expect(shownToken("--card")).toBe(customTheme("#f0e4cc").tokens["--card"]);

    document.documentElement.removeAttribute("style");
    loadPage();
    expect(shownTheme()).toBe("light");
    expect(shownToken("--background")).toBe("#f0e4cc");
  });

  it("makes a custom theme from any color picked", async () => {
    loadPage();
    renderApp("/", fakeApi());
    await choose(await openSettings(), "Custom");

    fireEvent.change(screen.getByLabelText("Pick a color"), { target: { value: "#3b5b8c" } });

    expect(shownToken("--background")).toBe("#3b5b8c");
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });

  it("takes a custom theme's colors off the page with the theme, and remembers its color", async () => {
    loadPage();
    renderApp("/", fakeApi());
    const select = await openSettings();
    await choose(select, "Custom");
    fireEvent.click(screen.getByRole("radio", { name: "Rose" }));

    await choose(select, "Dark");
    expect(shownTheme()).toBe("dark");
    expect(shownToken("--background")).toBe("");
    expect(shownToken("--card")).toBe("");

    await choose(select, "Custom");
    expect(screen.getByRole("radio", { name: "Rose" }).ariaChecked).toBe("true");
    expect(shownTheme()).toBe("light");
  });

  it("goes back to the default color of custom themes", async () => {
    loadPage();
    renderApp("/", fakeApi());
    await choose(await openSettings(), "Custom");
    expect(screen.queryByRole("button", { name: "Reset Theme color" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Rose" }));

    fireEvent.click(screen.getByRole("button", { name: "Reset Theme color" }));

    expect(shownToken("--background")).toBe(DEFAULT_THEME_COLOR);
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Midnight" }));
    expect(screen.queryByRole("button", { name: "Reset Theme color" })).toBeNull();
  });

  it("derives a stored custom theme again when the app starts", () => {
    const outdated = { ...customTheme("#f0e4cc"), tokens: { "--background": "#f0e4cc" } };
    localStorage.setItem("kanbranch-theme", "custom");
    localStorage.setItem("kanbranch-custom-theme", JSON.stringify(outdated));
    loadPage();
    expect(shownToken("--card")).toBe("");

    refreshCustomTheme();

    expect(shownToken("--card")).toBe(customTheme("#f0e4cc").tokens["--card"]);
  });

  it("turns the glass off at once and keeps it off on the next visit", async () => {
    loadPage();
    expect(shownGlass().on).toBe(true);
    renderApp("/", fakeApi());
    await openSettings();
    const glass = screen.getByRole("switch", { name: "Glass" });
    const blur = blurSlider();

    fireEvent.click(glass);
    expect(shownGlass().on).toBe(false);
    expect(blur.disabled).toBe(true);

    document.documentElement.removeAttribute("data-glass-off");
    loadPage();
    expect(shownGlass().on).toBe(false);

    fireEvent.click(glass);
    expect(shownGlass().on).toBe(true);
    expect(blur.disabled).toBe(false);
  });

  it("changes the blur of the glass at once and keeps it on the next visit", async () => {
    loadPage();
    expect(shownGlass().blur).toBe("");
    renderApp("/", fakeApi());
    await openSettings();
    const blur = blurSlider();
    expect(blur.value).toBe("32");

    fireEvent.change(blur, { target: { value: "12" } });
    expect(shownGlass().blur).toBe("12px");
    expect(screen.getByText("12 px")).toBeDefined();

    document.documentElement.removeAttribute("style");
    loadPage();
    expect(shownGlass().blur).toBe("12px");
  });

  it("offers to reset only what was changed, and forgets the choice", async () => {
    loadPage();
    renderApp("/", fakeApi());
    const theme = await openSettings();
    const glass = screen.getByRole("switch", { name: "Glass" });
    const blur = blurSlider();
    const resets = () =>
      screen.queryAllByRole("button", { name: /^Reset / }).map(({ ariaLabel }) => ariaLabel);
    const reset = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    expect(resets()).toEqual([]);

    await choose(theme, "Dark");
    fireEvent.change(blur, { target: { value: "3" } });
    expect(resets()).toEqual(["Reset Theme", "Reset Glass blur"]);

    reset("Reset Glass blur");
    expect(blur.value).toBe("32");
    expect(shownGlass().blur).toBe("");
    expect(document.activeElement).toBe(blur);

    reset("Reset Theme");
    expect(shownTheme()).toBe("light");
    expect(document.activeElement).toBe(theme);

    fireEvent.click(glass);
    expect(resets()).toEqual(["Reset Glass"]);
    reset("Reset Glass");
    expect(shownGlass().on).toBe(true);
    expect(document.activeElement).toBe(glass);

    expect(resets()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it("starts the slider at the blur of the styles", () => {
    expect(styles).toContain(`--glass-blur: ${GLASS_BLUR.default}px;`);
  });

  it("links to the source code where the server says it is, and to the licenses", async () => {
    const sourceUrl = "https://git.example.com/kanbranch";
    renderApp(
      "/",
      fakeApi().on("GET /api/v1/about", () => json({ sourceUrl })),
    );
    await openWindow("About");

    const source = await screen.findByRole("link", { name: "Source code" });
    expect(source.getAttribute("href")).toBe(sourceUrl);
    const licenses = screen.getByRole("link", { name: "Third-party licenses" });
    expect(licenses.getAttribute("href")).toBe("/third-party-notices.txt");
    expect(screen.getByText(`KanBranch ${KANBRANCH_VERSION}`)).toBeDefined();
    const reactFlow = screen.getByRole("link", { name: "React Flow" });
    expect(reactFlow.getAttribute("href")).toBe("https://reactflow.dev");
  });

  it("leaves out the source code and support when the server has no address for them", async () => {
    const api = fakeApi();
    renderApp("/", api);
    await openWindow("About");

    await waitFor(() => expect(api.requests.map(({ path }) => path)).toContain("/api/v1/about"));
    expect(screen.queryByRole("link", { name: "Source code" })).toBeNull();
    expect(screen.queryByText("Support")).toBeNull();
  });

  it("says where to write for help, when the server has an address for it", async () => {
    renderApp(
      "/",
      fakeApi().on("GET /api/v1/about", () => json({ supportEmail: "help@example.com" })),
    );
    await openWindow("About");

    const support = await screen.findByRole("link", { name: "help@example.com" });
    expect(support.getAttribute("href")).toBe("mailto:help@example.com");
  });

  it("focuses itself when it opens, not the name, which nobody asked to change", async () => {
    renderApp("/", fakeApi());
    const settings = await openWindow("Account");

    await waitFor(() => expect(document.activeElement).toBe(settings));
    expect(within(settings).getByRole("textbox", { name: "Name" })).toBeDefined();
  });

  it("shows one tab at a time, and the one it showed last when it opens again", async () => {
    renderApp("/", fakeApi());
    const settings = await openWindow("Account");
    expect(within(settings).getByRole("textbox", { name: "Name" })).toBeDefined();
    expect(within(settings).queryByRole("combobox", { name: "Theme" })).toBeNull();

    fireEvent.click(within(settings).getByRole("tab", { name: "Appearance" }));
    expect(await within(settings).findByRole("combobox", { name: "Theme" })).toBeDefined();
    fireEvent.click(within(settings).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
    // The account menu stays open behind the window.
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const reopened = await screen.findByRole("dialog", { name: "Settings" });
    expect(within(reopened).getByRole("tab", { name: "Appearance", selected: true })).toBeDefined();
    expect(within(reopened).queryByRole("textbox", { name: "Name" })).toBeNull();
  });

  it("stays open while the page behind it changes", async () => {
    const router = renderApp("/", apiWithWorkspace());
    await openSettings();

    const nav = within(screen.getByRole("navigation", { name: "Workspaces" }));
    fireEvent.click(await nav.findByRole("link", { name: "Acme" }));

    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeDefined();
  });
});
