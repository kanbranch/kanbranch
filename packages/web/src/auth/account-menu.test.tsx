import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

/**
 * Stands in for Better Auth's endpoints. Its client keeps the `fetch` it finds when the module
 * loads, so the stub goes in before any import.
 */
const authFetch = vi.hoisted(() => {
  const mock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function apiWithWorkspace() {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
}

describe("AccountMenu", () => {
  it("opens under whoever is signed in, and closes again", async () => {
    renderApp("/", apiWithWorkspace());

    const account = await screen.findByRole("button", { name: "Ada" });
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();

    fireEvent.click(account);
    expect(account.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeDefined();

    fireEvent.click(account);
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("opens the viewer's settings over the page they are on", async () => {
    const router = renderApp("/workspaces/workspace", apiWithWorkspace());

    fireEvent.click(await screen.findByRole("button", { name: "Ada" }));
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(settings);

    expect(await screen.findByRole("dialog", { name: "Settings" })).toBeDefined();
    expect(settings.getAttribute("aria-expanded")).toBe("true");
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
  });

  it("signs out without asking the API for anything that needs a session", async () => {
    const signedOut = Promise.withResolvers<Response>();
    authFetch.mockReturnValueOnce(signedOut.promise);
    authFetch.mockImplementation(async () => json(null));
    const api = apiWithWorkspace().on("GET /api/v1/about", () =>
      json({ sourceUrl: "https://git.example.com/kanbranch" }),
    );
    const router = renderApp("/", api);
    await screen.findByText("No boards yet.");
    const requestsBefore = api.requests.length;

    fireEvent.click(screen.getByRole("button", { name: "Ada" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("button", { name: "Sign out" })).toHaveProperty("disabled", true);
    signedOut.resolve(json({ success: true }));

    await waitFor(() => expect(router.state.location.href).toBe("/sign-in"));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeDefined();
    expect(await screen.findByRole("link", { name: "Source code" })).toBeDefined();
    expect(api.requests.slice(requestsBefore).map(({ path }) => path)).toEqual(["/api/v1/about"]);
  });
});
