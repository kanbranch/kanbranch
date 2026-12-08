import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { migrateDatabase } from "./migrate";

// The first test migrates a scratch database it creates and drops; the others run against the
// development database, which `pnpm db:migrate` keeps current, so they change nothing.

const databaseUrl = process.env.DATABASE_URL;
const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

describe.skipIf(databaseUrl === undefined)("migrateDatabase", () => {
  it("applies every migration to an empty database", async () => {
    const admin = postgres(databaseUrl ?? "", { max: 1, onnotice: () => {} });
    const name = `kanbranch_migrate_test_${process.pid}`;
    const scratchUrl = new URL(databaseUrl ?? "");
    scratchUrl.pathname = `/${name}`;
    await admin.unsafe(`create database "${name}"`);
    try {
      await migrateDatabase(scratchUrl.toString(), migrationsFolder);

      const scratch = postgres(scratchUrl.toString(), { max: 1 });
      const triggers = await scratch<{ tgname: string }[]>`
        select tgname from pg_trigger where tgname like '%notify_change' order by tgname`;
      await scratch.end();
      expect(triggers.map((trigger) => trigger.tgname)).toEqual([
        "board_columns_notify_change",
        "boards_notify_change",
        "cards_notify_change",
        "dependencies_notify_change",
      ]);
    } finally {
      await admin.unsafe(`drop database if exists "${name}" with (force)`);
      await admin.end();
    }
  });

  it("leaves a current database alone, even when two servers start together", async () => {
    await expect(
      Promise.all([
        migrateDatabase(databaseUrl ?? "", migrationsFolder),
        migrateDatabase(databaseUrl ?? "", migrationsFolder),
      ]),
    ).resolves.toEqual([undefined, undefined]);
  });

  it("fails on a missing migrations folder", async () => {
    await expect(
      migrateDatabase(databaseUrl ?? "", fileURLToPath(new URL("../nowhere", import.meta.url))),
    ).rejects.toThrow();
  });
});
