import { timingSafeEqual } from "node:crypto";

/** Whether `given` is `expected`, taking as long however much of it is right. */
export function isSameSecret(given: string, expected: string): boolean {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}
