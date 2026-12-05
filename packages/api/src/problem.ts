import { STATUS_CODES } from "node:http";
import { type Hook, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context, Env } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

const PROBLEM_CONTENT_TYPE = "application/problem+json";

const issueSchema = z.object({ path: z.string(), message: z.string() });

/** RFC 9457 problem details: the body of every error response. */
export const problemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.int(),
    detail: z.string().optional(),
    issues: z
      .array(issueSchema)
      .optional()
      .openapi({ description: "Present on validation failures: one entry per invalid field." }),
  })
  .openapi("Problem");

export type Problem = z.infer<typeof problemSchema>;
export type Issue = z.infer<typeof issueSchema>;

/** Throw from a handler to answer with a problem response. */
export class ProblemError extends Error {
  override name = "ProblemError";
  readonly status: ContentfulStatusCode;
  readonly issues: Issue[] | undefined;

  constructor(status: ContentfulStatusCode, detail: string, issues?: Issue[]) {
    super(detail);
    this.status = status;
    this.issues = issues;
  }
}

export function notFound(resource: string, id: string): ProblemError {
  return new ProblemError(404, `${resource} ${id} does not exist.`);
}

/** 400 for a body field that is well-formed but points at something unusable. */
export function invalidField(path: string, message: string): ProblemError {
  return new ProblemError(400, "Invalid request body.", [{ path, message }]);
}

/** OpenAPI response entry for a problem, for `createRoute({ responses })`. */
export function problemContent(description: string) {
  return { description, content: { [PROBLEM_CONTENT_TYPE]: { schema: problemSchema } } };
}

export function problemResponse(
  c: Context,
  status: ContentfulStatusCode,
  detail?: string,
  issues?: Issue[],
): Response {
  const problem: Problem = {
    type: "about:blank",
    title: STATUS_CODES[status] ?? "Error",
    status,
    ...(detail === undefined ? {} : { detail }),
    ...(issues === undefined ? {} : { issues }),
  };
  return c.body(JSON.stringify(problem), status, { "Content-Type": PROBLEM_CONTENT_TYPE });
}

const validationHook: Hook<unknown, Env, string, unknown> = (result, c) => {
  if (result.success) {
    return;
  }
  const issues = result.error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return problemResponse(c, 400, `Invalid request ${result.target}.`, issues);
};

/** Router whose request validation failures answer with a 400 problem. Use for every route group. */
export function createRouter(): OpenAPIHono {
  return new OpenAPIHono({ defaultHook: validationHook });
}
