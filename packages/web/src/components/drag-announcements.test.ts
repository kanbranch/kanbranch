import { describe, expect, it } from "vitest";
import { canceledText, droppedText, movedText, pickedUpText } from "./drag-announcements";

describe("drag announcements", () => {
  const inColumn = { group: "column In progress", position: 2, count: 4 };
  const inList = { group: undefined, position: 1, count: 3 };

  it("say what was picked up and dropped, and where it is, by name", () => {
    expect(pickedUpText('card "Ship"', inColumn)).toBe(
      'Picked up card "Ship". Column In progress, position 2 of 4.',
    );
    expect(droppedText('board "Plans"', inList)).toBe('Dropped board "Plans". Position 1 of 3.');
  });

  it("say only the new place on a move, and that a canceled item went back", () => {
    expect(movedText(inColumn)).toBe("Column In progress, position 2 of 4.");
    expect(canceledText('card "Ship"')).toBe('Canceled. Put card "Ship" back where it was.');
  });
});
