import { ApiError, createApiClient } from "@kanbranch/api-client";

/** The API client of the web app, which shares the API's origin and session cookie. */
export const api = createApiClient();

/** Why a call failed, in words for people: the problem's field messages when it has them. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.problem?.issues !== undefined) {
    return error.problem.issues.map((issue) => issue.message).join(" ");
  }
  return error instanceof Error ? error.message : String(error);
}
