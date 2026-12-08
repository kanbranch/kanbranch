import { ApiError, createApiClient } from "@kanbranch/api-client";

/**
 * The API client of the web app, which shares the API's origin and session cookie.
 *
 * It looks `fetch` up on every call instead of keeping the one it found when it loaded, so
 * tests can stand in for the API at any time.
 */
export const api = createApiClient({
  baseUrl: window.location.origin,
  fetch: (request) => fetch(request),
});

/** Why a call failed, in words for people: the problem's field messages when it has them. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.problem?.issues !== undefined) {
    return error.problem.issues.map((issue) => issue.message).join(" ");
  }
  return error instanceof Error ? error.message : String(error);
}
