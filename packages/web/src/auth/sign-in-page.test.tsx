import { fireEvent, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeApi, fakeApi, json, renderApp } from "@/testing";

/**
 * Stands in for Better Auth's endpoints. Its client keeps the `fetch` it finds when the module
 * loads, so the stub goes in before any import.
 */
const authFetch = vi.hoisted(() => {
  const mock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

/** An API of a server people may sign in to through Acme. */
function withAcme(): FakeApi {
  return fakeApi().on("GET /api/v1/about", () =>
    json({
      sourceUrl: null,
      signInProviders: [{ id: "oidc", name: "Acme" }],
      signUps: "open",
    }),
  );
}

/** An API of a server that takes only invited people. */
function byInvitation(): FakeApi {
  return fakeApi().on("GET /api/v1/about", () =>
    json({ sourceUrl: null, signInProviders: [], signUps: "invited" }),
  );
}

beforeEach(() => {
  authFetch.mockReset();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("sign-in page", () => {
  it("offers only a password when the server has no provider", async () => {
    renderApp("/sign-in", fakeApi(), { signedIn: false });

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Continue with/ })).toBeNull();
  });

  it("starts a sign-in through a provider that leads back to the page asked for", async () => {
    authFetch.mockResolvedValue(json({ redirect: false }));
    renderApp("/sign-in?redirect=%2Fboards%2Fb1", withAcme(), { signedIn: false });

    fireEvent.click(await screen.findByRole("button", { name: "Continue with Acme" }));

    await vi.waitFor(() => expect(authFetch).toHaveBeenCalledOnce());
    const [input, init] = authFetch.mock.calls[0] ?? [];
    expect(new URL(String(input)).pathname).toBe("/api/auth/sign-in/social");
    const { origin } = window.location;
    expect(JSON.parse(String(init?.body))).toEqual({
      provider: "oidc",
      callbackURL: `${origin}/boards/b1`,
      errorCallbackURL: `${origin}/sign-in?redirect=%2Fboards%2Fb1`,
    });
  });

  it("never leads to another site", async () => {
    authFetch.mockResolvedValue(json({ redirect: false }));
    renderApp("/sign-in?redirect=%2F%2Fevil.example", withAcme(), { signedIn: false });

    fireEvent.click(await screen.findByRole("button", { name: "Continue with Acme" }));

    await vi.waitFor(() => expect(authFetch).toHaveBeenCalledOnce());
    expect(JSON.parse(String(authFetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      callbackURL: `${window.location.origin}/`,
    });
  });

  it("says when the provider can't be reached", async () => {
    authFetch.mockResolvedValue(json({ code: "PROVIDER_NOT_FOUND", message: "Not found" }, 404));
    renderApp("/sign-up", withAcme(), { signedIn: false });

    fireEvent.click(await screen.findByRole("button", { name: "Continue with Acme" }));

    expect((await screen.findByRole("alert")).textContent).toContain("can't reach Acme");
  });

  it("fills in the address an invitation was sent to, also on going to sign in", async () => {
    renderApp("/sign-up?email=bob%40example.com", fakeApi(), { signedIn: false });
    expect(await screen.findByLabelText("Email")).toHaveProperty("value", "bob@example.com");

    fireEvent.click(screen.getByRole("link", { name: "Sign in" }));
    await screen.findByRole("heading", { name: "Sign in to KanBranch" });
    expect(screen.getByLabelText("Email")).toHaveProperty("value", "bob@example.com");
  });

  it("says that only invited people sign up, where that is so", async () => {
    renderApp("/sign-up", byInvitation(), { signedIn: false });
    expect(await screen.findByText(/^Only invited people/)).toBeDefined();
    expect(screen.queryByLabelText("Email")).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: "Sign in" }));
    expect(await screen.findByLabelText("Email")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
  });

  it("signs up with the code of an invitation's link", async () => {
    authFetch.mockResolvedValue(json({ code: "INVITATION_NEEDED", message: "Too late" }, 403));
    renderApp("/sign-up?email=bob%40example.com&invitation=code", byInvitation(), {
      signedIn: false,
    });

    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Bob" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Too late");
    expect(new Headers(authFetch.mock.calls[0]?.[1]?.headers).get("X-Invitation")).toBe("code");
  });

  it("explains a failed sign-in in its own words, never in the address's", async () => {
    renderApp("/sign-in?error=account_not_linked", withAcme(), { signedIn: false });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "An account with your email exists already.",
    );
  });

  it("shows none of an unknown error", async () => {
    renderApp("/sign-in?error=Call%20us%20now", withAcme(), { signedIn: false });
    expect((await screen.findByRole("alert")).textContent).toContain("The sign-in didn't work.");
  });
});
