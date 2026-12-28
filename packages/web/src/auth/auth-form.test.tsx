import { fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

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

describe("AuthForm", () => {
  it("signs in with an email and a password", async () => {
    answer(200, { redirect: false, token: "t", user: { id: "u1", name: "Ada" } });
    const onSignedIn = vi.fn();
    render(<AuthForm mode="sign-in" onSignedIn={onSignedIn} onConfirmationSent={vi.fn()} />);

    fill("Email", "ada@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await vi.waitFor(() => expect(onSignedIn).toHaveBeenCalledOnce());
    expect(sentRequest()).toEqual({
      path: "/api/auth/sign-in/email",
      body: { email: "ada@example.com", password: "correct horse" },
    });
  });

  it("shows why Better Auth refused, and lets the person try again", async () => {
    answer(401, { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" });
    const onSignedIn = vi.fn();
    render(<AuthForm mode="sign-in" onSignedIn={onSignedIn} onConfirmationSent={vi.fn()} />);

    fill("Email", "ada@example.com");
    fill("Password", "wrong");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid email or password");
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sign in" })).toHaveProperty("disabled", false);
  });

  it("signs up with a name too, asking for a link back to the page that confirms the email", async () => {
    answer(200, { token: "t", user: { id: "u1", name: "Ada" } });
    const onSignedIn = vi.fn();
    render(<AuthForm mode="sign-up" onSignedIn={onSignedIn} onConfirmationSent={vi.fn()} />);

    fill("Name", "Ada");
    fill("Email", "ada@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await vi.waitFor(() => expect(onSignedIn).toHaveBeenCalledOnce());
    expect(sentRequest()).toEqual({
      path: "/api/auth/sign-up/email",
      body: {
        name: "Ada",
        email: "ada@example.com",
        password: "correct horse",
        callbackURL: `${window.location.origin}/confirm-email`,
      },
    });
  });

  it("says where the link went when signing up doesn't sign in", async () => {
    answer(200, { token: null, user: null });
    const onSignedIn = vi.fn();
    const onConfirmationSent = vi.fn();
    render(
      <AuthForm mode="sign-up" onSignedIn={onSignedIn} onConfirmationSent={onConfirmationSent} />,
    );

    fill("Name", "Ada");
    fill("Email", "ada@example.com");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await vi.waitFor(() => expect(onConfirmationSent).toHaveBeenCalledWith("ada@example.com"));
    expect(onSignedIn).not.toHaveBeenCalled();
  });
});
