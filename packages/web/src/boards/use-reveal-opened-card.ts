import { useContext, useEffect, useEffectEvent } from "react";
import { useOpenWindowRect } from "@/components/content-area";
import type { Rect } from "@/components/window-position";
import { AppWindowsContext, cardWindowOf } from "@/layout/app-windows";
import { holdOutline } from "./show-card";

/**
 * Calls `reveal` with the card whose window opens to show it on the board `boardId` too, as the
 * board's history opens them, and where that window is on the screen, so a view brings the card
 * into sight beside it and returns its element, which stays outlined until the window closes and
 * then fades. A view that mounts while the window is open, e.g. the board's other view, shows it
 * too. Views rendered outside the app's layout have no windows, and show nothing.
 */
export function useRevealOpenedCard(
  boardId: string,
  reveal: (cardId: string, windowRect: Rect | undefined) => HTMLElement | undefined,
): void {
  const opened = cardWindowOf(useContext(AppWindowsContext)?.open);
  const target = opened?.reveal === true && opened.boardId === boardId ? opened : undefined;
  const windowRect = useOpenWindowRect();
  const onReveal = useEffectEvent((cardId: string) => reveal(cardId, windowRect()));
  useEffect(() => {
    if (target === undefined) {
      return;
    }
    let letGo: (() => void) | undefined;
    // A frame later the window is in place, and the one it replaced gone.
    const frame = requestAnimationFrame(() => {
      const card = onReveal(target.cardId);
      letGo = card === undefined ? undefined : holdOutline(card);
    });
    return () => {
      cancelAnimationFrame(frame);
      letGo?.();
    };
  }, [target]);
}
