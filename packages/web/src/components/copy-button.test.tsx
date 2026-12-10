import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "./copy-button";

describe("CopyButton", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("copies the text and says so in place, then offers to copy again", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CopyButton text="kb_secret" what="token" />);
    const button = screen.getByRole("button", { name: "Copy the token" });

    await act(async () => {
      fireEvent.click(button);
    });

    expect(writeText).toHaveBeenCalledWith("kb_secret");
    expect(button.textContent).toBe("Copied");
    expect(screen.getByRole("status").textContent).toBe("Copied the token.");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(button.textContent).toBe("Copy");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("stays as it was when the browser refuses to copy", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: () => Promise.reject(new Error("Not allowed")) },
    });
    render(<CopyButton text="kb_secret" what="token" />);
    const button = screen.getByRole("button", { name: "Copy the token" });

    await act(async () => {
      fireEvent.click(button);
    });

    expect(button.textContent).toBe("Copy");
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
