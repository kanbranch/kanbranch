import { render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, onTestFinished } from "vitest";
import { AppToaster } from "./app-toaster";

describe("AppToaster", () => {
  it("shows toasts at the bottom center, above windows' buttons and the phones' bar", async () => {
    onTestFinished(() => {
      toast.dismiss();
    });
    render(<AppToaster />);
    toast("Saved.");

    await waitFor(() => expect(document.querySelector("[data-sonner-toaster]")).not.toBeNull());
    const toaster = document.querySelector<HTMLElement>("[data-sonner-toaster]");
    expect(toaster?.dataset).toMatchObject({ yPosition: "bottom", xPosition: "center" });
    expect(toaster?.dataset.sonnerTheme).toBe("light");
    const offset = "calc(80px + var(--foot-bar-height))";
    expect(toaster?.style.getPropertyValue("--offset-bottom")).toBe(offset);
    expect(toaster?.style.getPropertyValue("--mobile-offset-bottom")).toBe(offset);
  });
});
