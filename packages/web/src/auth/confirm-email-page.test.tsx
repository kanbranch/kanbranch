import { fireEvent, screen } from "@testing-library/react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { fakeApi, json, renderApp } from "@/testing";

/** Stands in for Better Auth's endpoints, whose client keeps the `fetch` it finds on loading. */
const authFetch = vi.hoisted(() => {
  const mock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("ConfirmEmailPage", () => {
  it("says the email is confirmed", async () => {
    renderApp("/confirm-email", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("status")).textContent).toBe(
      "Thanks. Workspaces you were invited to are now on your home page, and people can add you to theirs.",
    );
    expect(screen.getByRole("link", { name: "Open KanBranch" }).getAttribute("href")).toBe("/");
  });

  it("says where to get a new link when this one didn't work", async () => {
    renderApp("/confirm-email?error=TOKEN_EXPIRED", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("alert")).textContent).toContain("ask for it in Settings");
  });

  it("asks people who aren't signed in to do so first", async () => {
    renderApp("/confirm-email?error=SIGN_IN_FIRST", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Sign in to the account this link is for",
    );
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
  });

  it("asks for the password where people confirm their email before they sign in", async () => {
    authFetch.mockResolvedValue(json({ token: "t", user: { id: "u1" } }));
    renderApp("/confirm-email?token=abc&email=bob%40example.com", fakeApi(), { signedIn: false });

    fireEvent.change(await screen.findByLabelText("Password"), { target: { value: "secret 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and sign in" }));

    await vi.waitFor(() => expect(authFetch).toHaveBeenCalled());
    const [input, init] = authFetch.mock.calls[0] ?? [];
    expect(new URL(String(input)).pathname).toBe("/api/auth/sign-in/email");
    expect(new Headers(init?.headers).get("X-Email-Token")).toBe("abc");
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "bob@example.com",
      password: "secret 1",
    });
  });

  it("says an email change was approved, and what comes next", async () => {
    renderApp("/confirm-email?change=approved", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("status")).textContent).toBe(
      "We emailed a link to your new address. Your email changes once you open it.",
    );
    expect(screen.getByText("Change approved")).toBeDefined();
  });

  it("says to change the email again when the approval link didn't work", async () => {
    renderApp("/confirm-email?change=approved&error=TOKEN_EXPIRED", fakeApi(), {
      signedIn: false,
    });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Change your email again in Settings",
    );
  });
});
