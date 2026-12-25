/** Which sides of a list that scrolls sideways have more of it beyond. */
export type HiddenSides = "none" | "start" | "end" | "both";

/** How far from an edge a list counts as there, since scrolling stops at whole pixels. */
const EDGE_SLACK_PX = 1;

/**
 * The sides of a list that scrolls sideways with more of it beyond, from its scroll position
 * (`scrollLeft`), the width it shows (`clientWidth`) and its whole width (`scrollWidth`).
 */
export function hiddenSides(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
): HiddenSides {
  const start = scrollLeft > EDGE_SLACK_PX;
  const end = scrollLeft + clientWidth < scrollWidth - EDGE_SLACK_PX;
  if (start && end) {
    return "both";
  }
  if (start) {
    return "start";
  }
  return end ? "end" : "none";
}

/** Whether `sides` include `side`. */
export function hidesSide(sides: HiddenSides, side: "start" | "end"): boolean {
  return sides === side || sides === "both";
}
