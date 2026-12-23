import type { QueryClient } from "@tanstack/react-query";
import { ACCOUNT, type AccountPreference } from "@/preferences/preferences";
import { preferenceNow, usePreference } from "@/preferences/use-preference";

/** How a board's tree shows the cards of the columns its viewer hides there. */
export type HiddenCardLook = "faint" | "gone";

export const HIDDEN_CARD_LOOKS: readonly HiddenCardLook[] = ["faint", "gone"];
export const DEFAULT_HIDDEN_CARD_LOOK: HiddenCardLook = "faint";

const HIDDEN_CARD_LOOK: AccountPreference = { owner: ACCOUNT, name: "tree-hidden-cards" };

/** The look kept as `stored`, or the default when it is none of them. */
export function hiddenCardLookOf(stored: string | null): HiddenCardLook {
  return HIDDEN_CARD_LOOKS.find((look) => look === stored) ?? DEFAULT_HIDDEN_CARD_LOOK;
}

/** How the tree shows the cards of hidden columns, which the viewer's account keeps, and a change of it. */
export function useHiddenCardLook(): [HiddenCardLook, (look: HiddenCardLook) => void] {
  return usePreference(HIDDEN_CARD_LOOK, hiddenCardLookOf, (look) => look);
}

/** How the tree shows the cards of hidden columns now, for code outside React. */
export function hiddenCardLookNow(queryClient: QueryClient): HiddenCardLook {
  return hiddenCardLookOf(preferenceNow(queryClient, HIDDEN_CARD_LOOK));
}
