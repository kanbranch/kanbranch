import { PROBLEM_TYPES as CLIENT_PROBLEM_TYPES } from "@kanbranch/api-client";
import { PROBLEM_TYPES } from "@kanbranch/core";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, renderApp } from "@/testing";

describe("ProblemTypePage", () => {
  it("describes a problem type at its path, signed out too", async () => {
    renderApp("/problems/card-locked", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("Card locked");
    expect(screen.getByText(/its board's lock policy blocks that/)).toBeDefined();
    expect(screen.getByRole("link", { name: "API reference" }).getAttribute("href")).toBe(
      "/api-docs",
    );
  });

  it("says when there is no such problem type", async () => {
    renderApp("/problems/nothing-wrong", fakeApi(), { signedIn: false });

    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "Unknown problem type",
    );
  });

  it("has a page for every problem type the API client tells apart", () => {
    expect(Object.values(PROBLEM_TYPES).map(({ type }) => type)).toEqual(
      expect.arrayContaining(Object.values(CLIENT_PROBLEM_TYPES)),
    );
  });
});
