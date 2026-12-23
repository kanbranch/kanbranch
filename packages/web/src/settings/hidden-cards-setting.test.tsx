import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, renderApp } from "@/testing";

describe("HiddenCardsSetting", () => {
  it("chooses how the tree shows hidden columns' cards, which the account keeps", async () => {
    const api = fakeApi();
    renderApp("/", api);
    fireEvent.click(await screen.findByRole("button", { name: "Ada" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const settings = await screen.findByRole("dialog", { name: "Settings" });
    fireEvent.click(within(settings).getByRole("tab", { name: "Appearance" }));
    const select = within(settings).getByRole("combobox", { name: "Hidden columns in the tree" });
    expect(within(select).getByText("Faint")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Reset Hidden columns in the tree" })).toBeNull();

    fireEvent.click(select);
    const option = await screen.findByRole("option", { name: "Not shown" });
    // The menu takes a click only when it also began on the option.
    fireEvent.pointerDown(option);
    fireEvent.click(option);

    expect(await within(select).findByText("Not shown")).toBeDefined();
    await waitFor(() =>
      expect(api.sent("PUT")).toEqual([
        expect.objectContaining({
          path: "/api/v1/preferences/tree-hidden-cards",
          body: { value: "gone" },
        }),
      ]),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset Hidden columns in the tree" }));
    expect(await within(select).findByText("Faint")).toBeDefined();
  });
});
