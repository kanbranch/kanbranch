import { ApiError } from "@kanbranch/api-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { InlineRename } from "./inline-rename";

function renderRename(onRename: (name: string) => Promise<unknown>): void {
  render(<InlineRename name="Planner" label="agent Planner" onRename={onRename} />);
}

function startRenaming(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "Rename agent Planner" }));
  return screen.getByRole("textbox", { name: "New name for agent Planner" });
}

describe("InlineRename", () => {
  it("saves the trimmed name on Enter and goes back to the button", async () => {
    const onRename = vi.fn(() => Promise.resolve());
    renderRename(onRename);

    const field = startRenaming();
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "  Scheduler " } });
    fireEvent.submit(field);

    const button = await screen.findByRole("button", { name: "Rename agent Planner" });
    expect(onRename).toHaveBeenCalledWith("Scheduler");
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("keeps the old name on Escape", () => {
    const onRename = vi.fn(() => Promise.resolve());
    renderRename(onRename);

    const field = startRenaming();
    fireEvent.change(field, { target: { value: "Scheduler" } });
    fireEvent.keyDown(field, { key: "Escape" });

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Planner")).toBeDefined();
    expect(onRename).not.toHaveBeenCalled();
  });

  it("closes without a request when the name didn't change", () => {
    const onRename = vi.fn(() => Promise.resolve());
    renderRename(onRename);

    fireEvent.click(startRenaming());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onRename).not.toHaveBeenCalled();
  });

  it("stays open with the reason when the rename fails", async () => {
    const refusal = new ApiError(400, {
      type: "about:blank",
      title: "Bad Request",
      status: 400,
      detail: "Invalid request body.",
      issues: [{ path: "name", message: "Too big: expected string to have <=200 characters" }],
    });
    renderRename(() => Promise.reject(refusal));

    const field = startRenaming();
    fireEvent.change(field, { target: { value: "Scheduler" } });
    fireEvent.submit(field);

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Too big: expected string to have <=200 characters",
    );
    expect(screen.getByRole("textbox")).toHaveProperty("value", "Scheduler");
  });
});
