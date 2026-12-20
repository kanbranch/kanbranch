/** How much a log entry matters. */
export type LogLevel = "info" | "warn" | "error";

/** What goes with a log entry's message, for programs to filter by: a status, an error. */
export type LogFields = Readonly<Record<string, unknown>>;

/** Writes the server's log, an entry at a time. */
export interface Logger {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

/**
 * A logger writing each entry as one line of JSON, which log collectors parse: its `time`,
 * `level` and `message`, then its fields. Errors among them become their name, message, the
 * fields they carry (such as a Postgres error's `code`), stack and cause. An entry whose fields
 * can't be written, as they hold a cycle, still logs its message, with why.
 *
 * @param write Takes each line, without its line break.
 * @param now The time entries get.
 */
export function jsonLogger(
  write: (line: string) => void,
  now: () => Date = () => new Date(),
): Logger {
  const writer =
    (level: LogLevel) =>
    (message: string, fields: LogFields = {}): void => {
      write(logLine({ time: now().toISOString(), level, message }, fields));
    };
  return { info: writer("info"), warn: writer("warn"), error: writer("error") };
}

/** Writes JSON lines to standard output, where container runtimes collect them. */
export const stdoutLogger: Logger = jsonLogger((line) => {
  process.stdout.write(`${line}\n`);
});

function logLine(head: LogFields, fields: LogFields): string {
  try {
    // The head comes first, and fields named like its keys can't change it.
    return JSON.stringify({ ...head, ...fields, ...head }, withErrors);
  } catch (error) {
    return JSON.stringify({ ...head, unloggedFields: String(error) });
  }
}

/** A replacer for `JSON.stringify`, which would write errors as `{}` and throw on bigints. */
function withErrors(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      // Own fields only, such as a Postgres error's `code`.
      ...Object.fromEntries(Object.entries(value)),
      stack: value.stack,
      cause: value.cause,
    };
  }
  return typeof value === "bigint" ? value.toString() : value;
}
