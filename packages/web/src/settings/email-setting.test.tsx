import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionQuery } from "@/api/queries";
import type { Session } from "@/auth/auth-client";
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

function renderSetting(emailVerified: boolean): void {
  const queryClient = new QueryClient();
  const now = new Date();
  const session: Session = {
    user: {
      id: "ada",
      name: "Ada",
      email: "ada@example.com",
      emailVerified,
      image: null,
      createdAt: now,
      updatedAt: now,
    },
    session: {
      id: "session",
      userId: "ada",
      token: "token",
      expiresAt: now,
      ipAddress: null,
      userAgent: null,
      createdAt: now,
      updatedAt: now,
    },
  };
  queryClient.setQueryData(sessionQuery().queryKey, session);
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
    expect(screen.queryByRole("button")).toBeNull();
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
});
