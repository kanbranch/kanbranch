import { describe, expect, it } from "vitest";
import { jsonLogger } from "./log";

const NOW = new Date("2026-12-20T10:00:00.000Z");

function recordingLogger() {
  const lines: string[] = [];
  const log = jsonLogger(
    (line) => lines.push(line),
    () => NOW,
  );
  return { log, lines, entries: () => lines.map((line) => JSON.parse(line) as unknown) };
}

describe("jsonLogger", () => {
  it("writes each entry as one line of JSON: time, level and message first, then its fields", () => {
    const { log, lines } = recordingLogger();

    log.info("Listening", { port: 3000 });
    log.warn("Slow\nanswer");

    expect(lines).toEqual([
      '{"time":"2026-12-20T10:00:00.000Z","level":"info","message":"Listening","port":3000}',
      '{"time":"2026-12-20T10:00:00.000Z","level":"warn","message":"Slow\\nanswer"}',
    ]);
  });

  it("keeps fields from changing the time, level or message", () => {
    const { log, entries } = recordingLogger();

    log.error("Failed", { level: "info", message: "Fine", status: 500 });

    expect(entries()).toEqual([
      { time: NOW.toISOString(), level: "error", message: "Failed", status: 500 },
    ]);
  });

  it("writes errors with their name, message, own fields, stack and cause", () => {
    const { log, entries } = recordingLogger();
    const cause = Object.assign(new Error("connection refused"), { code: "ECONNREFUSED" });
    const error = new TypeError("query failed", { cause });

    log.error("Unhandled error", { error, count: 2n });

    expect(entries()).toEqual([
      expect.objectContaining({
        count: "2",
        error: {
          name: "TypeError",
          message: "query failed",
          stack: expect.stringContaining("TypeError: query failed"),
          cause: {
            name: "Error",
            message: "connection refused",
            code: "ECONNREFUSED",
            stack: expect.any(String),
          },
        },
      }),
    ]);
  });

  it("still logs the message when its fields can't be written", () => {
    const { log, entries } = recordingLogger();
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;

    log.error("Odd", { cycle });

    expect(entries()).toEqual([
      {
        time: NOW.toISOString(),
        level: "error",
        message: "Odd",
        unloggedFields: expect.stringContaining("circular"),
      },
    ]);
  });
});
