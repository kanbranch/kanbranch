/** Failures in a row before the first wait: people mistype. */
const FREE_FAILURES = 5;
const FIRST_WAIT_MS = 5 * 1000;
const LONGEST_WAIT_MS = 5 * 60 * 1000;

/** How long after the last failure they are all forgotten. */
const FORGET_AFTER_MS = 60 * 60 * 1000;

/** How many keys are kept at most. Past it, those that failed longest ago are forgotten. */
const MAX_KEYS = 50_000;

interface Failures {
  readonly count: number;
  readonly last: number;
  readonly waitUntil: number;
}

/**
 * Slows down repeated failures at something, such as guessing one account's password: after a few,
 * each asks for a longer wait before the next try, up to 5 minutes, and never locks anyone out.
 * Kept in memory, as Better Auth's limits are, so one server process counts.
 */
export class GrowingWait {
  /** In the order they last failed. */
  readonly #failures = new Map<string, Failures>();

  /**
   * Counts a try at `key` as failed until `succeed` says otherwise, so tries sent at once count
   * too. While it has to wait, answers how many milliseconds are left, and counts nothing.
   */
  try(key: string, now = Date.now()): number | undefined {
    const earlier = this.#failures.get(key);
    if (earlier !== undefined && earlier.waitUntil > now) {
      return earlier.waitUntil - now;
    }
    const count =
      earlier === undefined || earlier.last <= now - FORGET_AFTER_MS ? 1 : earlier.count + 1;
    this.#failures.delete(key);
    this.#failures.set(key, { count, last: now, waitUntil: now + waitAfter(count) });
    this.#forgetOld(now);
    return undefined;
  }

  succeed(key: string): void {
    this.#failures.delete(key);
  }

  #forgetOld(now: number): void {
    for (const [key, { last }] of this.#failures) {
      if (last > now - FORGET_AFTER_MS && this.#failures.size <= MAX_KEYS) {
        return;
      }
      this.#failures.delete(key);
    }
  }
}

function waitAfter(failures: number): number {
  return failures < FREE_FAILURES
    ? 0
    : Math.min(FIRST_WAIT_MS * 2 ** (failures - FREE_FAILURES), LONGEST_WAIT_MS);
}
