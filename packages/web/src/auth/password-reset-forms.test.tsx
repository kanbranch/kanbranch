import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ForgotPasswordForm, NewPasswordForm } from "./password-reset-forms";

/**
 * Stands in for Better Auth's endpoints. Its client keeps the `fetch` it finds when the module
 * loads, so the stub goes in before any import.
 */
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

function answer(status: number, body: unknown): void {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

/** Path and JSON body of the one request the form sent. */
function sentRequest(): { path: string; body: unknown } {
  expect(fetchMock).toHaveBeenCalledOnce();
  const [input, init] = fetchMock.mock.calls[0] ?? [];
  const url = new URL(input instanceof Request ? input.url : String(input));
  return { path: url.pathname, body: JSON.parse(String(init?.body)) };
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

describe("ForgotPasswordForm", () => {
  it("asks for a link that leads back to this app's reset page", async () => {
    answer(200, { status: true, message: "If this email exists..." });
    const onSent = vi.fn();
    render(<ForgotPasswordForm onSent={onSent} />);

    fill("Email", "ada@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Send link" }));

    await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith("ada@example.com"));
    expect(sentRequest()).toEqual({
      path: "/api/auth/request-password-reset",
      body: { email: "ada@example.com", redirectTo: `${window.location.origin}/reset-password` },
    });
  });

  it("shows why it failed, and lets the person try again", async () => {
    answer(429, { message: "Too many requests. Please try again later." });
    const onSent = vi.fn();
    render(<ForgotPasswordForm onSent={onSent} />);

    fill("Email", "ada@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Send link" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Too many requests. Please try again later.",
    );
    expect(onSent).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send link" })).toHaveProperty("disabled", false);
  });
});

describe("NewPasswordForm", () => {
  it("sets the new password with the link's token", async () => {
    answer(200, { status: true });
    const onChanged = vi.fn();
    render(<NewPasswordForm token="t0ken" onChanged={onChanged} onExpired={vi.fn()} />);

    fill("New password", "a new password");
    fireEvent.click(screen.getByRole("button", { name: "Set password" }));

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(sentRequest()).toEqual({
      path: "/api/auth/reset-password",
      body: { newPassword: "a new password", token: "t0ken" },
    });
  });

  it("says when the link no longer works", async () => {
    answer(400, { code: "INVALID_TOKEN", message: "Invalid token" });
    const onChanged = vi.fn();
    const onExpired = vi.fn();
    render(<NewPasswordForm token="used" onChanged={onChanged} onExpired={onExpired} />);

    fill("New password", "a new password");
    fireEvent.click(screen.getByRole("button", { name: "Set password" }));

    await vi.waitFor(() => expect(onExpired).toHaveBeenCalledOnce());
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
