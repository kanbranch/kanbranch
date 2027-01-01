import { fireEvent, screen } from "@testing-library/react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { type FakeApi, fakeApi, json, renderApp } from "@/testing";

/** Answers Better Auth's client, which keeps the `fetch` it finds when its module loads. */
const authFetch = vi.hoisted(() => {
  const mock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Asks for a link to reset Ada's password, and returns what the page then says. */
async function askForLink(api: FakeApi): Promise<HTMLElement> {
  authFetch.mockResolvedValue(json({ status: true }));
  renderApp("/forgot-password", api, { signedIn: false });
  fireEvent.change(await screen.findByLabelText("Email"), {
    target: { value: "ada@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send link" }));
  return screen.findByText(/^If ada@example.com has an account here/);
}

describe("password reset pages", () => {
  it("leads from signing in to asking for a link", async () => {
    const router = renderApp("/sign-in", fakeApi(), { signedIn: false });

    fireEvent.click(await screen.findByRole("link", { name: "Forgot your password?" }));

    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeDefined();
    expect(router.state.location.pathname).toBe("/forgot-password");
  });

  it("says where to write when no email comes, if the server has an address for it", async () => {
    const api = fakeApi().on("GET /api/v1/about", () => json({ supportEmail: "help@example.com" }));
    const message = await askForLink(api);

    expect(message.textContent).toMatch(/No email\? Write to help@example\.com\.$/);
    expect(screen.getByRole("link", { name: "help@example.com" }).getAttribute("href")).toBe(
      "mailto:help@example.com",
    );
  });

  it("sends people to whoever runs the server when it has no address for help", async () => {
    const message = await askForLink(fakeApi());

    expect(message.textContent).toMatch(/No email\? Ask whoever runs this KanBranch\.$/);
  });

  it("offers a new link when the emailed one has expired", async () => {
    renderApp("/reset-password?error=INVALID_TOKEN", fakeApi());

    expect((await screen.findByRole("alert")).textContent).toContain(
      "This link has expired or was used already.",
    );
    expect(screen.getByRole("link", { name: "Ask for a new one" }).getAttribute("href")).toBe(
      "/forgot-password",
    );
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("asks for the new password when the link brings a token", async () => {
    renderApp("/reset-password?token=t0ken", fakeApi());

    expect(await screen.findByLabelText("New password")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
