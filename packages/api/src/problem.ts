import { STATUS_CODES } from "node:http";
import { type Hook, OpenAPIHono, z } from "@hono/zod-openapi";
import { PROBLEM_TYPES, type ProblemKind } from "@kanbranch/core";
import type { Context, ValidationTargets } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "./principal";

const PROBLEM_CONTENT_TYPE = "application/problem+json";

/** A part of a request that holds fields, as problems name it. */
export type RequestPart = "body" | "path" | "query" | "headers" | "cookies";

/** The request part each of Hono's validation targets reads. */
const REQUEST_PARTS: Record<keyof ValidationTargets, RequestPart> = {
  json: "body",
  form: "body",
  param: "path",
  query: "query",
  header: "headers",
  cookie: "cookies",
};

const issueSchema = z.object({ path: z.string(), message: z.string() });

/** RFC 9457 problem details: the body of every error response. */
export const problemSchema = z
  .object({
    type: z.string().openapi({
      description: `\`about:blank\`, or one of these problem types, whose path on the server describes them:\n\n${Object.values(
        PROBLEM_TYPES,
      )
        .map(({ type, title, status }) => `- \`${type}\`: ${title} (${status})`)
        .join("\n")}`,
    }),
    title: z.string(),
    status: z.int(),
    detail: z.string().optional(),
    issues: z
      .array(issueSchema)
      .optional()
      .openapi({ description: "Present on validation failures: one entry per invalid field." }),
    cycle: z.array(z.uuid()).optional().openapi({
      description:
        "Present when a dependency would close a cycle: card ids in dependency order, the first repeated at the end.",
    }),
    lockedCards: z.array(z.uuid()).optional().openapi({
      description:
        "Present when locked cards keep a column from changing to a later category: their ids.",
    }),
    revision: z.string().optional().openapi({
      description: "Present when a card changed since it was read: its revision now.",
    }),
  })
  .openapi("Problem");

export type Problem = z.infer<typeof problemSchema>;
export type Issue = z.infer<typeof issueSchema>;

/** What a problem can carry beyond its status and detail. */
export interface ProblemOptions
  extends Pick<Problem, "issues" | "cycle" | "lockedCards" | "revision"> {
  /** Gives the problem its own `type` and `title`. Leave out for a plain status problem. */
  readonly kind?: ProblemKind | undefined;
}

/** Throw from a handler to answer with a problem response. */
export class ProblemError extends Error {
  override name = "ProblemError";
  readonly status: ContentfulStatusCode;
  readonly options: ProblemOptions;

  constructor(status: ContentfulStatusCode, detail: string, options: ProblemOptions = {}) {
    super(detail);
    this.status = status;
    this.options = options;
  }
}

export function notFound(resource: string, id: string): ProblemError {
  return new ProblemError(404, `${resource} ${id} does not exist.`);
}

/**
 * 400 for a field that is well-formed but points at something unusable.
 *
 * @param part Where the field is: the body unless told otherwise.
 */
export function invalidField(
  path: string,
  message: string,
  part: RequestPart = "body",
): ProblemError {
  return new ProblemError(400, invalidPartMessage(part), { issues: [{ path, message }] });
}

function invalidPartMessage(part: RequestPart): string {
  return `Invalid request ${part}.`;
}

/** OpenAPI response entry for a problem, for `createRoute({ responses })`. */
export function problemContent(description: string) {
  return { description, content: { [PROBLEM_CONTENT_TYPE]: { schema: problemSchema } } };
}

/** Longer than any message for people. Some name what a request holds, which may be megabytes. */
const MAX_ISSUE_MESSAGE_LENGTH = 1000;

function shortened({ path, message }: Issue): Issue {
  return message.length <= MAX_ISSUE_MESSAGE_LENGTH
    ? { path, message }
    : { path, message: `${message.slice(0, MAX_ISSUE_MESSAGE_LENGTH)}...` };
}

export function problemResponse(
  c: Context,
  status: ContentfulStatusCode,
  detail?: string,
  options: ProblemOptions = {},
): Response {
  const { kind, issues, ...extensions } = options;
  const problem: Problem = {
    ...(kind === undefined
      ? { type: "about:blank", title: STATUS_CODES[status] ?? "Error" }
      : { type: PROBLEM_TYPES[kind].type, title: PROBLEM_TYPES[kind].title }),
    status,
    ...(detail === undefined ? {} : { detail }),
    ...(issues === undefined ? {} : { issues: issues.map(shortened) }),
    ...extensions,
  };
  return c.body(JSON.stringify(problem), status, { "Content-Type": PROBLEM_CONTENT_TYPE });
}

const validationHook: Hook<unknown, AppEnv, string, unknown> = (result, c) => {
  if (result.success) {
    return;
  }
  const issues = result.error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return problemResponse(c, 400, invalidPartMessage(REQUEST_PARTS[result.target]), { issues });
};

/** Router whose request validation failures answer with a 400 problem. Use for every route group. */
export function createRouter(): OpenAPIHono<AppEnv> {
  return new OpenAPIHono<AppEnv>({ defaultHook: validationHook });
}
