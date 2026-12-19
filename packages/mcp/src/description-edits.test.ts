import { describe, expect, it } from "vitest";
import { editedDescription } from "./description-edits";

describe("editedDescription", () => {
  it("applies each edit to the text the ones before it leave", () => {
    const edited = editedDescription("Needs 25. Ship it.", [
      { oldText: "Needs 25", newText: "Needs #25" },
      { oldText: "#25. Ship", newText: "#25.\n\nShip" },
      { oldText: " it", newText: "" },
    ]);

    expect(edited).toBe("Needs #25.\n\nShip.");
  });

  it("refuses an old text that isn't there", () => {
    expect(() => editedDescription("Ship it.", [{ oldText: "ship", newText: "Ship" }])).toThrow(
      "The old text is not in the description: copy it exactly from get_card. Nothing was saved.",
    );
  });

  it("refuses an old text that occurs more than once, overlapping ones included", () => {
    const edits = [
      { oldText: "Ship", newText: "Send" },
      { oldText: "aa", newText: "a" },
    ];

    expect(() => editedDescription("Ship aaa", edits)).toThrow(
      "Edit 2's old text occurs 2 times in the description: give more of the text around it. Nothing was saved.",
    );
  });
});
