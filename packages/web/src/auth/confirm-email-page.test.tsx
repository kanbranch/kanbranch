import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, renderApp } from "@/testing";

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

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Ask for a new one in Settings",
    );
  });

  it("asks people who aren't signed in to do so first", async () => {
    renderApp("/confirm-email?error=SIGN_IN_FIRST", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Sign in to the account this link is for",
    );
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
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
