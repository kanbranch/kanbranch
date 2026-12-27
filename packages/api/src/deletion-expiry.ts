import type { Database } from "@kanbranch/db";
import type { Logger } from "./log";
import { forgetCardsDeletedBefore } from "./store/deleted-cards";
import { forgetPartsDeletedBefore } from "./store/deleted-parts";

/** How long boards keep what was deleted from them to restore, unless the server is told. */
export const DEFAULT_DELETED_KEEP_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Forgets for good the cards, columns and levels deleted more than `keepDays` before `now`, of
 * every board. The boards' histories still say they were deleted.
 */
export async function forgetExpiredDeletions(
  db: Database,
  keepDays: number,
  now = new Date(),
): Promise<void> {
  const expired = new Date(now.getTime() - keepDays * DAY_MS);
  await forgetCardsDeletedBefore(db, expired);
  await forgetPartsDeletedBefore(db, expired);
}

/**
 * Forgets expired deletions now and then every hour, until `signal` aborts. A failure is logged,
 * and the next hour tries again.
 */
export function keepForgettingDeletions(
  db: Database,
  { keepDays, log, signal }: { keepDays: number; log: Logger; signal: AbortSignal },
): void {
  const forget = () => {
    forgetExpiredDeletions(db, keepDays).catch((error: unknown) =>
      log.error("Could not forget expired deletions", { error }),
    );
  };
  forget();
  const timer = setInterval(forget, HOUR_MS);
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}
