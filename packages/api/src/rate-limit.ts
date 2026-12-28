/**
 * Limits how often each person does something in a while, such as sending emails, so a server open
 * to anyone can't be used to flood others or be worn out. Kept in memory, as Better Auth's limits are, so one server process counts.
 */
export class RateLimit {
  readonly #taken = new Map<string, number[]>();
  readonly #limit: number;
  readonly #windowMs: number;

  constructor({ limit, windowMs }: { limit: number; windowMs: number }) {
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  /** Counts one more by `userId`, unless they did it too often: then answers false. */
  take(userId: string, now = Date.now()): boolean {
    for (const [id, times] of this.#taken) {
      const recent = times.filter((time) => time > now - this.#windowMs);
      if (recent.length === 0) {
        this.#taken.delete(id);
      } else {
        this.#taken.set(id, recent);
      }
    }
    const times = this.#taken.get(userId) ?? [];
    if (times.length >= this.#limit) {
      return false;
    }
    this.#taken.set(userId, [...times, now]);
    return true;
  }
}
