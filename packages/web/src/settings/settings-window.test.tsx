import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import themeScript from "../../public/theme.js?raw";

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

function apiWithWorkspace(): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/members", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
}

/** Opens the window from the account menu, and finds its theme dropdown. */
async function openSettings(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "Ada" }));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  const settings = await screen.findByRole("dialog", { name: "Settings" });
  return within(settings).getByRole("combobox", { name: "Theme" });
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
    vi.spyOn(window, "matchMedia").mockReturnValue(system as unknown as MediaQueryList);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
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

  it("stays open while the page behind it changes", async () => {
    const router = renderApp("/", apiWithWorkspace());
    await openSettings();

    const nav = within(screen.getByRole("navigation", { name: "Workspaces" }));
    fireEvent.click(await nav.findByRole("link", { name: "Acme" }));

    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeDefined();
  });

  it("keeps Escape from the page behind it", async () => {
    const router = renderApp("/workspaces/new", apiWithWorkspace());
    await openSettings();

    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.pathname).toBe("/workspaces/new");

    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});
