import { useContext, useEffect, useEffectEvent, useRef } from "react";
import { useOpenWindowRect } from "@/components/content-area";
import type { Rect } from "@/components/window-position";
import { AppWindowsContext, cardWindowOf } from "@/layout/app-windows";
import { holdOutline } from "./show-card";

/**
 * Calls `reveal` with the card whose window is open on the board `boardId`, when the window opens
 * to show it on the board too, as the board's history opens them, or was open when the view
 * mounted, as when the viewer switches views, and with where that window is on the screen, so the
 * view brings the card into sight beside it and returns its element, which stays outlined until the
 * window closes and then fades. Views rendered outside the app's layout have no windows, and show
 * nothing. Returns the id of the card it shows, if any.
 */
export function useRevealOpenedCard(
  boardId: string,
  reveal: (cardId: string, windowRect: Rect | undefined) => HTMLElement | undefined,
): string | undefined {
  const opened = cardWindowOf(useContext(AppWindowsContext)?.open);
  const onBoard = opened?.boardId === boardId ? opened : undefined;
  const openAtMount = useRef(onBoard);
  const target =
    onBoard !== undefined && (onBoard.reveal === true || onBoard === openAtMount.current)
      ? onBoard
      : undefined;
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
  return target?.cardId;
}
