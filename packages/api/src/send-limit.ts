/**
 * Limits how many emails each person sends in a while, so a server open to anyone can't be used
 * to flood others. Kept in memory, as Better Auth's limits are, so one server process counts.
 */
export class SendLimit {
  readonly #sent = new Map<string, number[]>();
  readonly #limit: number;
  readonly #windowMs: number;

  constructor({ limit, windowMs }: { limit: number; windowMs: number }) {
    this.#limit = limit;
    this.#windowMs = windowMs;
  }

  /** Counts one more email from `senderId`, unless they sent too many: then answers false. */
  take(senderId: string, now = Date.now()): boolean {
    for (const [id, times] of this.#sent) {
      const recent = times.filter((time) => time > now - this.#windowMs);
      if (recent.length === 0) {
        this.#sent.delete(id);
      } else {
        this.#sent.set(id, recent);
      }
    }
    const times = this.#sent.get(senderId) ?? [];
    if (times.length >= this.#limit) {
      return false;
    }
    this.#sent.set(senderId, [...times, now]);
    return true;
  }
}
