import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, renderApp } from "@/testing";

describe("password reset pages", () => {
  it("leads from signing in to asking for a link", async () => {
    const router = renderApp("/sign-in", fakeApi(), { signedIn: false });

    fireEvent.click(await screen.findByRole("link", { name: "Forgot your password?" }));

    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeDefined();
    expect(router.state.location.pathname).toBe("/forgot-password");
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
