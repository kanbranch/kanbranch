import { randomUUID } from "node:crypto";
import type { BoardDetail, Card } from "@kanbranch/api-client";
import { test as base, expect, type Locator, type Page } from "@playwright/test";

/** A card to put on a test's board, in the column named `column`. */
export interface CardSpec {
  readonly title: string;
  readonly column: string;
}

/** What a test asks its board to hold. */
export interface BoardSpec {
  readonly cards: readonly CardSpec[];
  /** Dependencies by title: the first card is a prerequisite of the second. */
  readonly links?: readonly (readonly [string, string])[];
}

/** A board made for one test. */
export interface TestBoard {
  readonly id: string;
  /**
   * The card titled `title`, as the API made it.
   *
   * @throws Error if the test asked for no such card.
   */
  readonly card: (title: string) => Card;
}

/**
 * The tests' API calls go through the page's own request context, so they share its cookies:
 * the session they sign up with is the page's. Given an API token, they are an agent's instead,
 * as the API judges requests with an `Authorization` header by it alone.
 */
export class Api {
  readonly #page: Page;
  readonly #origin: string;
  readonly #token: string | undefined;

  constructor(page: Page, origin: string, token?: string) {
    this.#page = page;
    this.#origin = origin;
    this.#token = token;
  }

  /** The same calls, made as the agent whose API token `token` is. */
  withToken(token: string): Api {
    return new Api(this.#page, this.#origin, token);
  }

  async call<Answer>(method: string, path: string, body?: unknown): Promise<Answer> {
    const response = await this.#page.request.fetch(path, {
      method,
      headers: {
        Origin: this.#origin,
        ...(this.#token === undefined ? {} : { Authorization: `Bearer ${this.#token}` }),
      },
      ...(body === undefined ? {} : { data: body }),
    });
    if (!response.ok()) {
      throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`);
    }
    return response.status() === 204 ? (undefined as Answer) : ((await response.json()) as Answer);
  }

  board(boardId: string): Promise<BoardDetail> {
    return this.call<BoardDetail>("GET", `/api/v1/boards/${boardId}`);
  }
}

/** Where the development servers' emails end up (Mailpit, in compose.yaml). */
const MAILPIT_URL = `http://127.0.0.1:${process.env.MAILPIT_WEB_PORT ?? "8025"}`;

/** Opens the link emailed to the page's user on signing up, which some actions wait for. */
export async function confirmEmail(page: Page): Promise<void> {
  const session = await page.request.get("/api/auth/get-session");
  const { user } = (await session.json()) as { user: { email: string } };
  const query = encodeURIComponent(`to:${user.email}`);
  let link: string | undefined;
  await expect(async () => {
    const mail = await page.request.get(`${MAILPIT_URL}/view/latest.txt?query=${query}`);
    link = (await mail.text()).match(/http\S+\/verify-email\S+/)?.[0];
    expect(link).toBeDefined();
  }).toPass({ timeout: 10_000 });
  await page.goto(link ?? "");
  await expect(page).toHaveURL(/\/confirm-email$/);
}

/** The name of the column holding the card titled `title` on `board`, as the API says. */
export function columnOf(board: BoardDetail, title: string): string | undefined {
  const card = board.cards.find((candidate) => candidate.title === title);
  return board.columns.find((column) => column.id === card?.columnId)?.name;
}

/** A card as a board view draws it. */
export function cardIn(page: Page, card: Card): Locator {
  return page.locator(`[data-card-id="${card.id}"]`);
}

export const test = base.extend<{
  api: Api;
  makeBoard: (spec: BoardSpec) => Promise<TestBoard>;
  pageErrors: undefined;
}>({
  // A test fails when the page logs an error or throws one nobody catches, even if it looks right.
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") {
          errors.push(message.text());
        }
      });
      await use(undefined);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],

  // Each test signs up a user of its own, so tests can run at once.
  api: async ({ page, baseURL }, use) => {
    if (baseURL === undefined) {
      throw new Error("The tests need a baseURL: the web app's address.");
    }
    const api = new Api(page, new URL(baseURL).origin);
    await api.call("POST", "/api/auth/sign-up/email", {
      email: `e2e-${randomUUID()}@example.com`,
      password: `e2e-${randomUUID()}`,
      name: "End to end",
    });
    await use(api);
  },

  makeBoard: async ({ api }, use) => {
    const workspaceIds: string[] = [];
    await use(async (spec) => {
      const workspace = await api.call<{ id: string }>("POST", "/api/v1/workspaces", {
        name: "End to end",
      });
      workspaceIds.push(workspace.id);
      const board = await api.call<BoardDetail>(
        "POST",
        `/api/v1/workspaces/${workspace.id}/boards`,
        { name: "Board" },
      );
      const cards = new Map<string, Card>();
      const card = (title: string): Card => {
        const found = cards.get(title);
        if (found === undefined) {
          throw new Error(`The board has no card titled ${title}.`);
        }
        return found;
      };
      for (const { title, column } of spec.cards) {
        const columnId = board.columns.find(({ name }) => name === column)?.id;
        if (columnId === undefined) {
          throw new Error(`The board has no column named ${column}.`);
        }
        cards.set(
          title,
          await api.call<Card>("POST", `/api/v1/boards/${board.id}/cards`, { title, columnId }),
        );
      }
      for (const [prerequisite, dependent] of spec.links ?? []) {
        await api.call(
          "PUT",
          `/api/v1/cards/${card(dependent).id}/prerequisites/${card(prerequisite).id}`,
        );
      }
      return { id: board.id, card };
    });
    for (const workspaceId of workspaceIds) {
      await api.call("DELETE", `/api/v1/workspaces/${workspaceId}`);
    }
  },
});

export { expect } from "@playwright/test";
