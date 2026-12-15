import { render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, onTestFinished } from "vitest";
import { AppToaster } from "./app-toaster";

describe("AppToaster", () => {
  it("shows toasts at the bottom center, above the side panels' buttons", async () => {
    onTestFinished(() => {
      toast.dismiss();
    });
    render(<AppToaster />);
    toast("Saved.");

    await waitFor(() => expect(document.querySelector("[data-sonner-toaster]")).not.toBeNull());
    const toaster = document.querySelector<HTMLElement>("[data-sonner-toaster]");
    expect(toaster?.dataset).toMatchObject({ yPosition: "bottom", xPosition: "center" });
    expect(toaster?.dataset.sonnerTheme).toBe("light");
    expect(toaster?.style.getPropertyValue("--offset-bottom")).toBe("80px");
    expect(toaster?.style.getPropertyValue("--mobile-offset-bottom")).toBe("80px");
  });
});
