import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionQuery } from "@/api/queries";
import { fixtureSession } from "@/testing";
import { EmailSetting } from "./email-setting";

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
 * session, which stays Ada's.
 */
function answer(status: number, body: unknown, emailVerified = true): void {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    return url.pathname === "/api/auth/get-session"
      ? Response.json(fixtureSession({ emailVerified }))
      : Response.json(body, { status });
  });
}

/** Path and JSON body of the first request sent. */
function firstRequest(): { path: string; body: unknown } {
  const [input, init] = fetchMock.mock.calls[0] ?? [];
  const url = new URL(input instanceof Request ? input.url : String(input));
  return { path: url.pathname, body: JSON.parse(String(init?.body)) };
}

function renderSetting(emailVerified: boolean): void {
  const queryClient = new QueryClient();
  queryClient.setQueryData(sessionQuery().queryKey, fixtureSession({ emailVerified }));
  render(
    <QueryClientProvider client={queryClient}>
      <EmailSetting />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("EmailSetting", () => {
  it("shows a confirmed email as confirmed, with nothing to send", () => {
    renderSetting(true);

    expect(screen.getByText("ada@example.com")).toBeDefined();
    expect(screen.getByText("Confirmed")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();
  });

  it("sends a new link while the email isn't confirmed", async () => {
    fetchMock.mockResolvedValue(Response.json({ status: true }));
    renderSetting(false);

    expect(screen.getByText(/not confirmed yet/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Send a new link" }));

    expect((await screen.findByRole("status")).textContent).toBe("Sent. Check your email.");
    const [input, init] = fetchMock.mock.calls[0] ?? [];
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.pathname).toBe("/api/auth/send-verification-email");
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "ada@example.com",
      callbackURL: `${window.location.origin}/confirm-email`,
    });
  });

  it("changes a confirmed email through links that approve and confirm it", async () => {
    answer(200, { status: true });
    renderSetting(true);

    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    const field = screen.getByRole("textbox", { name: "New email" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "ada@example.org" } });
    fireEvent.submit(field);

    expect((await screen.findByRole("status")).textContent).toBe(
      "Check ada@example.com to approve the change. We'll then email ada@example.org a link, and your email changes once you open it.",
    );
    expect(firstRequest()).toEqual({
      path: "/api/auth/change-email",
      body: {
        newEmail: "ada@example.org",
        callbackURL: `${window.location.origin}/confirm-email?change=approved`,
      },
    });
    expect(screen.queryByRole("textbox", { name: "New email" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change email" }));
  });

  it("changes an unconfirmed email at once, with a link to confirm the new one", async () => {
    answer(200, { status: true }, false);
    renderSetting(false);

    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    const field = screen.getByRole("textbox", { name: "New email" });
    fireEvent.change(field, { target: { value: "ada@example.org" } });
    fireEvent.submit(field);

    expect((await screen.findByRole("status")).textContent).toBe(
      "Sent a link to ada@example.org to confirm it.",
    );
    expect(firstRequest().body).toEqual({
      newEmail: "ada@example.org",
      callbackURL: `${window.location.origin}/confirm-email`,
    });
  });

  it("keeps the field with the reason when the change is refused, and Escape drops it", async () => {
    answer(400, { message: "Email is the same", code: "EMAIL_IS_THE_SAME" });
    renderSetting(true);

    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    const field = screen.getByRole("textbox", { name: "New email" });
    fireEvent.submit(field);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "ADA@example.com" } });
    fireEvent.submit(field);
    expect(screen.getByRole("alert").textContent).toBe("That is your email already.");

    fireEvent.change(field, { target: { value: "taken@example.com" } });
    fireEvent.submit(field);
    expect((await screen.findByRole("alert")).textContent).toBe("Email is the same");

    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "New email" })).toBeNull();
  });
});
