import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IssuedTokenDialog } from "./issued-token-dialog";

const issued = { agentName: "Planner", secret: "kb_secret-value" };

describe("IssuedTokenDialog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the secret once and copies it", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<IssuedTokenDialog issued={issued} open onClose={() => {}} />);

    expect(await screen.findByRole("alertdialog", { name: "Token for Planner" })).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Token" })).toHaveProperty(
      "value",
      "kb_secret-value",
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith("kb_secret-value");
  });

  it("closes through Done only", async () => {
    const onClose = vi.fn();
    render(<IssuedTokenDialog issued={issued} open onClose={onClose} />);
    const dialog = await screen.findByRole("alertdialog");

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
