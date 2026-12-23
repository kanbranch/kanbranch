import { type ApiClient, unwrap, type Workspace } from "@kanbranch/api-client";
import type { UnlockCondition } from "@kanbranch/core";
import { z } from "zod";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMBER = /^#?([1-9]\d*)$/;

/** The number in a card reference such as `#12` or `12`, or undefined for an id. */
export function cardNumberIn(ref: string): number | undefined {
  const match = NUMBER.exec(ref.trim());
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** An input naming a card the way people do, by its number, or by its id. */
export function cardRefInput(description: string) {
  return z
    .string()
    .trim()
    .refine(
      (ref) => UUID.test(ref) || cardNumberIn(ref) !== undefined,
      "Give a card's number as #12, or its id.",
    )
    .describe(`${description} Its number as #12, or its id.`);
}

/**
 * Turns card references into ids. Numbers count per workspace, and an agent belongs to one, so
 * a number is looked up in the only workspace the agent can use, which is fetched once and also
 * serves tools that search it.
 */
export class CardRefs {
  readonly #api: ApiClient;
  #workspaceId: Promise<string> | undefined;

  constructor(api: ApiClient) {
    this.#api = api;
  }

  /**
   * The id of the card `ref` names.
   *
   * @throws ApiError if no card has that number in the workspace.
   * @throws Error if the caller can use several workspaces, so a number names no one card.
   */
  async idOf(ref: string): Promise<string> {
    const number = cardNumberIn(ref);
    if (number === undefined) {
      return ref.trim();
    }
    const workspaceId = await this.workspaceId();
    const card = await unwrap(
      this.#api.GET("/api/v1/workspaces/{workspaceId}/cards/{number}", {
        params: { path: { workspaceId, number } },
      }),
    );
    return card.id;
  }

  /**
   * The id of the deleted card `ref` names, which its board still keeps to restore.
   *
   * @throws ApiError if no deleted card with that number is kept.
   * @throws Error if the caller can use several workspaces, so a number names no one card.
   */
  async deletedIdOf(ref: string): Promise<string> {
    const number = cardNumberIn(ref);
    if (number === undefined) {
      return ref.trim();
    }
    const deleted = await unwrap(
      this.#api.GET("/api/v1/workspaces/{workspaceId}/deleted-cards/{number}", {
        params: { path: { workspaceId: await this.workspaceId(), number } },
      }),
    );
    return deleted.id;
  }

  /** The rule with every card it names given by id. */
  async ruleWithIds(rule: UnlockCondition): Promise<UnlockCondition> {
    if (rule.type === "cardDone") {
      return { ...rule, card: await this.idOf(rule.card) };
    }
    const conditions = await Promise.all(rule.conditions.map((child) => this.ruleWithIds(child)));
    return { ...rule, conditions };
  }

  /**
   * The id of the only workspace the caller can use.
   *
   * @throws Error if the caller can use several workspaces, or none.
   */
  workspaceId(): Promise<string> {
    this.#workspaceId ??= this.workspace().then(
      ({ id }) => id,
      (error: unknown) => {
        this.#workspaceId = undefined;
        throw error;
      },
    );
    return this.#workspaceId;
  }

  /**
   * The only workspace the caller can use, as it is now, with the caller's role in it.
   *
   * @throws Error if the caller can use several workspaces, or none.
   */
  async workspace(): Promise<Workspace> {
    const { items } = await unwrap(this.#api.GET("/api/v1/workspaces"));
    const [only] = items;
    if (only === undefined || items.length > 1) {
      throw new Error(
        `Card numbers and searches count per workspace, and you can use ${items.length} workspaces: give cards by id instead.`,
      );
    }
    return only;
  }
}
