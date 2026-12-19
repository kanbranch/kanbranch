/** How long a card that was just shown stays outlined, for the eye to find it. */
const SHOWN_MS = 1600;

const shownTimers = new WeakMap<HTMLElement, number>();

/** Whether the viewer is fine with the page moving by itself, e.g. scrolling smoothly. */
export function motionAllowed(): boolean {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Focuses `focusTarget` without scrolling and outlines `card` for a moment. Bringing the card
 * into sight is the caller's.
 */
export function pointOutCard(card: HTMLElement, focusTarget: HTMLElement): void {
  focusTarget.focus({ preventScroll: true });
  outlineCard(card);
}

/**
 * Outlines `card` for a moment, through its `data-shown` attribute, which index.css styles, and
 * leaves the focus where it is, e.g. in the field a new card was typed in.
 */
export function outlineCard(card: HTMLElement): void {
  window.clearTimeout(shownTimers.get(card));
  card.removeAttribute("data-shown");
  // Reading the layout in between starts the fading again on a card that was still outlined.
  void card.offsetWidth;
  card.setAttribute("data-shown", "");
  shownTimers.set(
    card,
    window.setTimeout(() => card.removeAttribute("data-shown"), SHOWN_MS),
  );
}
