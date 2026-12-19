import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, renderApp } from "@/testing";

describe("ConfirmEmailPage", () => {
  it("says the email is confirmed", async () => {
    renderApp("/confirm-email", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("status")).textContent).toBe(
      "Thanks. People can now add you to their workspaces.",
    );
    expect(screen.getByRole("link", { name: "Open KanBranch" }).getAttribute("href")).toBe("/");
  });

  it("says where to get a new link when this one didn't work", async () => {
    renderApp("/confirm-email?error=TOKEN_EXPIRED", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Ask for a new one in Settings",
    );
  });
});
