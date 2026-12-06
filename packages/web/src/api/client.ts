import createClient from "openapi-fetch";
import type { paths } from "./schema";
import type { Problem } from "./types";

/** Typed client for the KanBranch API, served from the same origin as the app. */
export const api = createClient<paths>();

/** Problem `type`s the API uses for errors clients handle specially. */
export const PROBLEM_TYPES = {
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
 * The body of an `api` call that answers with one, for use in query functions.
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
 * Waits for an `api` call that answers without a body, such as a 204.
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

/** Why a call failed, in words for people: the problem's field messages when it has them. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.problem?.issues !== undefined) {
    return error.problem.issues.map((issue) => issue.message).join(" ");
  }
  return error instanceof Error ? error.message : String(error);
}

function isProblem(value: unknown): value is Problem {
  return typeof value === "object" && value !== null && "status" in value && "title" in value;
}
