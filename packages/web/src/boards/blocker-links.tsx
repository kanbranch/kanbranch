import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

/** A locked card whose list of blockers is open, and the cards on it. */
interface OpenLock {
  readonly cardId: string;
  readonly blockerIds: readonly string[];
}

type SetOpenLock = (change: (current: OpenLock | undefined) => OpenLock | undefined) => void;

const OpenLockContext = createContext<OpenLock | undefined>(undefined);
const SetOpenLockContext = createContext<SetOpenLock | undefined>(undefined);

/**
 * For board views that draw the links between cards: an open lock's list highlights those to the
 * cards that block it, through `useIsBlockingLink`, instead of drawing lines of its own.
 */
export function BlockerLinksProvider({ children }: { children: ReactNode }) {
  const [openLock, setOpenLock] = useState<OpenLock | undefined>(undefined);
  return (
    <SetOpenLockContext value={setOpenLock}>
      <OpenLockContext value={openLock}>{children}</OpenLockContext>
    </SetOpenLockContext>
  );
}

/** Whether the board view draws links, which show what blocks a card. */
export function useDrawsLinks(): boolean {
  return useContext(SetOpenLockContext) !== undefined;
}

/** Whether the link between these cards is one that keeps the card of the open lock locked. */
export function useIsBlockingLink(prerequisiteId: string, dependentId: string): boolean {
  const openLock = useContext(OpenLockContext);
  return openLock?.cardId === dependentId && openLock.blockerIds.includes(prerequisiteId);
}

/** While shown, highlights the links from `blockerIds` to the locked card `cardId`. */
export function BlockerLinks({
  cardId,
  blockerIds,
}: {
  cardId: string;
  blockerIds: readonly string[];
}) {
  const setOpenLock = useContext(SetOpenLockContext);
  // The board makes the list again each time it changes, mostly with the same cards.
  const joinedIds = blockerIds.join(" ");

  useEffect(() => {
    const shown: OpenLock = { cardId, blockerIds: joinedIds.split(" ") };
    setOpenLock?.(() => shown);
    // Another lock's list may have opened before this one closed.
    return () => setOpenLock?.((current) => (current === shown ? undefined : current));
  }, [setOpenLock, cardId, joinedIds]);

  return null;
}
