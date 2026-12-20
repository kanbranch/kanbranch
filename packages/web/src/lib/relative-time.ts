const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS = [
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
] as const;

/** How long ago `time` was, in words: "just now", "5 minutes ago", "yesterday". */
export function timeAgo(time: string, now: Date): string {
  const seconds = (now.getTime() - new Date(time).getTime()) / 1000;
  for (const [unit, size] of UNITS) {
    if (seconds >= size) {
      return relativeTime.format(-Math.floor(seconds / size), unit);
    }
  }
  return "just now";
}

/** How long until `time`, in words: "in 5 minutes", "tomorrow", "in 30 days". */
export function timeUntil(time: string, now: Date): string {
  const seconds = (new Date(time).getTime() - now.getTime()) / 1000;
  for (const [unit, size] of UNITS) {
    if (seconds >= size) {
      return relativeTime.format(Math.round(seconds / size), unit);
    }
  }
  return "in less than a minute";
}
