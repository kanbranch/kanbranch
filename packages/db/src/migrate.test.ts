import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { migrateDatabase } from "./migrate";

// The first tests migrate scratch databases they create and drop; the others run against the
// development database, which `pnpm db:migrate` keeps current, so they change nothing.

const databaseUrl = process.env.DATABASE_URL;
const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

/** Runs `work` against a new, empty database, dropped afterwards. */
async function withScratchDatabase(work: (url: string) => Promise<void>): Promise<void> {
  const admin = postgres(databaseUrl ?? "", { max: 1, onnotice: () => {} });
  const name = `kanbranch_migrate_test_${process.pid}_${Math.random().toString(36).slice(2)}`;
  const scratchUrl = new URL(databaseUrl ?? "");
  scratchUrl.pathname = `/${name}`;
  await admin.unsafe(`create database "${name}"`);
  try {
    await work(scratchUrl.toString());
  } finally {
    await admin.unsafe(`drop database if exists "${name}" with (force)`);
    await admin.end();
  }
}

interface Journal {
  entries: { tag: string }[];
}

/**
 * A copy of the migrations folder that ends with the migration `lastTag`, for databases as an
 * older KanBranch left them. Removed with the returned function.
 */
async function migrationsUpTo(
  lastTag: string,
): Promise<{ folder: string; remove: () => Promise<void> }> {
  const journalPath = join(migrationsFolder, "meta", "_journal.json");
  const journal = JSON.parse(await readFile(journalPath, "utf8")) as Journal;
  const last = journal.entries.findIndex((entry) => entry.tag === lastTag);
  if (last === -1) throw new Error(`No migration ${lastTag}.`);
  const entries = journal.entries.slice(0, last + 1);

  const folder = await mkdtemp(join(tmpdir(), "kanbranch-migrations-"));
  await mkdir(join(folder, "meta"));
  await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const { tag } of entries) {
    await copyFile(join(migrationsFolder, `${tag}.sql`), join(folder, `${tag}.sql`));
  }
  return { folder, remove: () => rm(folder, { recursive: true, force: true }) };
}

describe.skipIf(databaseUrl === undefined)("migrateDatabase", () => {
  it("applies every migration to an empty database", async () => {
    await withScratchDatabase(async (url) => {
      await migrateDatabase(url, migrationsFolder);

      const scratch = postgres(url, { max: 1 });
      const triggers = await scratch<{ tgname: string }[]>`
        select tgname from pg_trigger where tgname like '%notify%' order by tgname`;
      await scratch.end();
      expect(triggers.map((trigger) => trigger.tgname)).toEqual([
        "agents_notify_change",
        "api_tokens_notify_change",
        "board_columns_notify_change",
        "board_columns_notify_workspace_change",
        "boards_notify_change",
        "boards_notify_workspace_change",
        "card_tags_notify_change",
        "cards_notify_change",
        "cards_notify_workspace_change",
        "dependencies_notify_change",
        "invitations_notify_change",
        "scale_levels_notify_change",
        "scale_levels_notify_workspace_change",
        "scales_notify_change",
        "scales_notify_workspace_change",
        "tags_notify_change",
        "tags_notify_workspace_change",
        "users_notify_workspaces",
        "workspace_members_notify_change",
        "workspace_members_notify_membership",
        "workspaces_notify_change",
      ]);
    });
  });

  it("numbers the cards made before cards had numbers, in each workspace by age", async () => {
    await withScratchDatabase(async (url) => {
      const older = await migrationsUpTo("0006_card_numbers");
      try {
        await migrateDatabase(url, older.folder);
      } finally {
        await older.remove();
      }

      const scratch = postgres(url, { max: 1, onnotice: () => {} });
      try {
        async function workspaceWithCards(name: string, cards: [string, string][]) {
          const [workspace] =
            await scratch`insert into workspaces (name) values (${name}) returning id`;
          const [board] = await scratch`
            insert into boards (workspace_id, name) values (${workspace?.id}, ${name}) returning id`;
          const [column] = await scratch`
            insert into board_columns (workspace_id, board_id, name, category, position)
            values (${workspace?.id}, ${board?.id}, 'To do', 'not_started', 'a0') returning id`;
          for (const [index, [title, createdAt]] of cards.entries()) {
            await scratch`
              insert into cards (workspace_id, board_id, column_id, title, position, created_at)
              values (${workspace?.id}, ${board?.id}, ${column?.id}, ${title}, ${`a${index}`}, ${createdAt})`;
          }
        }
        // Made in another order than their age, which is what counts.
        await workspaceWithCards("Home", [
          ["Second", "2026-01-02T00:00:00Z"],
          ["First", "2026-01-01T00:00:00Z"],
          ["Third", "2026-01-03T00:00:00Z"],
        ]);
        await workspaceWithCards("Away", [["Only", "2026-01-01T00:00:00Z"]]);
        await workspaceWithCards("Empty", []);

        await migrateDatabase(url, migrationsFolder);

        const cards = await scratch<{ title: string; number: number }[]>`
          select title, number from cards order by title`;
        expect(cards.map(({ title, number }) => `${title} #${number}`)).toEqual([
          "First #1",
          "Only #1",
          "Second #2",
          "Third #3",
        ]);
        const counters = await scratch<{ name: string; last_card_number: number }[]>`
          select name, last_card_number from workspaces order by name`;
        expect(counters.map(({ name, last_card_number }) => `${name} ${last_card_number}`)).toEqual(
          ["Away 1", "Empty 0", "Home 3"],
        );
      } finally {
        await scratch.end();
      }
    });
  });

  it("counts the emails of people who signed up before confirmation as confirmed", async () => {
    await withScratchDatabase(async (url) => {
      const older = await migrationsUpTo("0008_require_card_numbers");
      try {
        await migrateDatabase(url, older.folder);
      } finally {
        await older.remove();
      }

      const scratch = postgres(url, { max: 1, onnotice: () => {} });
      try {
        await scratch`insert into users (name, email) values ('Ada', 'ada@example.com')`;
        const [workspace] =
          await scratch`insert into workspaces (name) values ('Acme') returning id`;
        const [robot] = await scratch`
          insert into users (name, email) values ('Robot', 'robot@kanbranch.invalid') returning id`;
        await scratch`
          insert into workspace_members (workspace_id, user_id, role)
          values (${workspace?.id}, ${robot?.id}, 'member')`;
        await scratch`insert into agents (user_id, workspace_id) values (${robot?.id}, ${workspace?.id})`;

        await migrateDatabase(url, migrationsFolder);

        const users = await scratch<{ name: string; email_verified: boolean }[]>`
          select name, email_verified from users order by name`;
        expect(users).toEqual([
          { name: "Ada", email_verified: true },
          { name: "Robot", email_verified: false },
        ]);
      } finally {
        await scratch.end();
      }
    });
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
