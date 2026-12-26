import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type { components, paths } from "./schema";

type Schemas = components["schemas"];

// Names for the API's shapes. `schema.d.ts` is generated: run `pnpm generate:api`.
export type SignInProvider = Schemas["SignInProvider"];
export type Workspace = Schemas["Workspace"];
export type WorkspaceExport = Schemas["WorkspaceExport"];
export type WorkspaceRole = Schemas["WorkspaceRole"];
export type Member = Schemas["Member"];
export type Invitation = Schemas["Invitation"];
export type Agent = Schemas["Agent"];
export type AgentRole = Schemas["AgentRole"];
export type ApiToken = Schemas["ApiToken"];
export type IssuedApiToken = Schemas["IssuedApiToken"];
export type Board = Schemas["Board"];
export type BoardSummary = Schemas["BoardSummary"];
export type BoardDetail = Schemas["BoardDetail"];
export type Column = Schemas["Column"];
export type ColumnPreset = Schemas["ColumnPreset"];
export type Card = Schemas["Card"];
export type Contributor = Schemas["Contributor"];
export type WorkspaceCard = Schemas["WorkspaceCard"];
export type CardScale = Schemas["CardScale"];
export type Scale = Schemas["Scale"];
export type Level = Schemas["Level"];
export type LevelColor = Schemas["LevelColor"];
export type Tag = Schemas["Tag"];
export type SavedTree = Schemas["SavedTree"];
export type TreeGroup = Schemas["TreeGroup"];
export type Preference = Schemas["Preference"];
export type Dependency = Schemas["Dependency"];
export type UnlockCondition = Schemas["UnlockCondition"];
export type MovedCard = Schemas["MovedCard"];
export type RestoredCard = Schemas["RestoredCard"];
export type HistoryEntry = Schemas["HistoryEntry"];
export type BoardChange = Schemas["BoardChange"];
export type CardEdits = Schemas["CardEdits"];
export type CardAtChange = Schemas["CardAtChange"];
export type Problem = Schemas["Problem"];

type DeepReadonly<Value> = Value extends readonly (infer Item)[]
  ? readonly DeepReadonly<Item>[]
  : Value extends object
    ? { readonly [Key in keyof Value]: DeepReadonly<Value[Key]> }
    : Value;

/** An unlock rule whose arrays may be readonly, such as one built with core's functions. */
export type ReadonlyUnlockCondition = DeepReadonly<UnlockCondition>;

/** A rule in the API's shape: the same data, with arrays the generated types accept. */
export function toApiCondition(condition: ReadonlyUnlockCondition): UnlockCondition {
  switch (condition.type) {
    case "cardDone":
      return { type: "cardDone", card: condition.card };
    case "all":
    case "any":
      return { type: condition.type, conditions: condition.conditions.map(toApiCondition) };
    case "atLeast":
      return {
        type: "atLeast",
        count: condition.count,
        conditions: condition.conditions.map(toApiCondition),
      };
  }
}

/** Typed client for the KanBranch API. Paths include the `/api/v1` prefix. */
export type ApiClient = ReturnType<typeof createClient<paths>>;

export interface ApiClientOptions {
  /** Origin of the deployment, e.g. `https://kanbranch.example.com`. The web app, served from it, leaves this out. */
  readonly baseUrl?: string | undefined;
  /** An agent's API token, sent as a bearer token. Leave out to rely on the session cookie. */
  readonly token?: string | undefined;
  /** Replaces the global `fetch`, e.g. to call an app in the same process. */
  readonly fetch?: ((request: Request) => Promise<Response>) | undefined;
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  return createClient<paths>({
    baseUrl: options.baseUrl,
    headers: options.token === undefined ? {} : { Authorization: `Bearer ${options.token}` },
    fetch: options.fetch,
  });
}

/** Problem `type`s the API uses for errors clients handle specially. */
export const PROBLEM_TYPES = {
  cardChanged: "/problems/card-changed",
  cardLocked: "/problems/card-locked",
  dependencyCycle: "/problems/dependency-cycle",
} as const;

/** A failed API call, with the RFC 9457 problem when the server sent one. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  readonly problem: Problem | undefined;

  constructor(status: number, problem: Problem | undefined) {
    super(problem?.detail ?? problem?.title ?? `The API answered with status ${status}.`);
    this.status = status;
    this.problem = problem;
  }
}

/**
 * The body of an API call that answers with one.
 *
 * @throws ApiError when the API answers with an error status.
 */
export async function unwrap<Data>(
  call: Promise<{ data?: Data; error?: unknown; response: Response }>,
): Promise<Data> {
  const { data, error, response } = await call;
  if (!response.ok || data === undefined) {
    throw new ApiError(response.status, isProblem(error) ? error : undefined);
  }
  return data;
}

/**
 * Waits for an API call that answers without a body, such as a 204.
 *
 * @throws ApiError when the API answers with an error status.
 */
export async function ensureOk(
  call: Promise<{ error?: unknown; response: Response }>,
): Promise<void> {
  const { error, response } = await call;
  if (!response.ok) {
    throw new ApiError(response.status, isProblem(error) ? error : undefined);
  }
}

function isProblem(value: unknown): value is Problem {
  return typeof value === "object" && value !== null && "status" in value && "title" in value;
}
