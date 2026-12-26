import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionQuery } from "@/api/queries";
import { fixtureSession } from "@/testing";
import { AccountNameSetting, PasswordSetting } from "./account-settings";

/**
 * Stands in for Better Auth's endpoints. Its client keeps the `fetch` it finds when the module
 * loads, so the stub goes in before any import.
 */
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

/**
 * Answers requests with `body`, a new response each time, as bodies are read once, except the
 * session, which stays Ada's, and the ways she signs in (`signsInWith`).
 */
function answer(status: number, body: unknown, signsInWith = "credential"): void {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    switch (url.pathname) {
      case "/api/auth/get-session":
        return Response.json(fixtureSession());
      case "/api/auth/list-accounts":
        return Response.json([{ id: "account", providerId: signsInWith }]);
      default:
        return Response.json(body, { status });
    }
  });
}

/** Path and JSON body of the first change sent. */
function firstRequest(): { path: string; body: unknown } {
  const [input, init] =
    fetchMock.mock.calls.find(([, options]) => options?.method === "POST") ?? [];
  const url = new URL(input instanceof Request ? input.url : String(input));
  return { path: url.pathname, body: JSON.parse(String(init?.body)) };
}

function renderSettings(): void {
  const queryClient = new QueryClient();
  queryClient.setQueryData(sessionQuery().queryKey, fixtureSession());
  render(
    <QueryClientProvider client={queryClient}>
      <AccountNameSetting />
      <PasswordSetting />
    </QueryClientProvider>,
  );
}

function fill(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  fetchMock.mockReset();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("AccountNameSetting", () => {
  it("renames the account on Enter", async () => {
    answer(200, { status: true });
    renderSettings();

    const field = screen.getByRole("textbox", { name: "Name" });
    expect(field).toHaveProperty("value", "Ada");
    fireEvent.change(field, { target: { value: " Ada Lovelace " } });
    fireEvent.submit(field);

    await vi.waitFor(() =>
      expect(firstRequest()).toEqual({
        path: "/api/auth/update-user",
        body: { name: "Ada Lovelace" },
      }),
    );
  });
});

describe("PasswordSetting", () => {
  it("changes the password with the current one, signing out other devices", async () => {
    answer(200, { token: "token" });
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Current password"));
    fill("Current password", "the old one");
    fill("New password", "a new password");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect((await screen.findByRole("status")).textContent).toBe("Password changed.");
    expect(firstRequest()).toEqual({
      path: "/api/auth/change-password",
      body: {
        currentPassword: "the old one",
        newPassword: "a new password",
        revokeOtherSessions: true,
      },
    });
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });

  it("emails a link to set one to people who only sign in through a provider", async () => {
    answer(200, { status: true }, "oidc");
    renderSettings();

    fireEvent.click(await screen.findByRole("button", { name: "Send link" }));

    expect((await screen.findByRole("status")).textContent).toBe("Sent. Check your email.");
    expect(firstRequest()).toEqual({
      path: "/api/auth/request-password-reset",
      body: {
        email: "ada@example.com",
        redirectTo: `${window.location.origin}/reset-password`,
      },
    });
    expect(screen.queryByRole("button", { name: "Change password" })).toBeNull();
  });

  it("shows why the change was refused, and Escape drops the form", async () => {
    answer(400, { message: "Invalid password", code: "INVALID_PASSWORD" });
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    fill("Current password", "wrong");
    fill("New password", "a new password");
    fireEvent.submit(screen.getByLabelText("New password"));

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid password");
    fireEvent.keyDown(screen.getByLabelText("New password"), { key: "Escape" });
    expect(screen.queryByLabelText("Current password")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change password" }));
  });
});
