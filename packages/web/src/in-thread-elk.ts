import ElkBundled from "elkjs/lib/elk.bundled.js";
import type { ELK } from "elkjs/lib/elk-api";

/**
 * Stands in for ELK's web worker API in tests, which jsdom gives no workers: the same ELK,
 * whatever the arguments, run in the caller's thread. Vite's config aliases it for tests only.
 */
export default function InThreadElk(): ELK {
  return new ElkBundled();
}
