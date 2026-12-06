import type { OpenAPIHono } from "@hono/zod-openapi";
import { API_PREFIX } from "./app";

export interface InProcessResponse<Body> {
  readonly status: number;
  readonly body: Body;
}

/**
 * Calls an app in the same process, without a server. Paths are relative to `/api/v1`.
 *
 * Bodies are parsed, not validated: `Body` is what the caller expects, so check `status` first.
 */
export interface InProcessClient {
  get<Body = unknown>(path: string): Promise<InProcessResponse<Body>>;
  post<Body = unknown>(path: string, body?: unknown): Promise<InProcessResponse<Body>>;
  put<Body = unknown>(path: string, body?: unknown): Promise<InProcessResponse<Body>>;
  patch<Body = unknown>(path: string, body?: unknown): Promise<InProcessResponse<Body>>;
  delete<Body = unknown>(path: string): Promise<InProcessResponse<Body>>;
}

export function inProcessClient(app: OpenAPIHono): InProcessClient {
  async function send<Body>(method: string, path: string, body?: unknown) {
    const response = await app.request(`${API_PREFIX}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: (text === "" ? undefined : JSON.parse(text)) as Body };
  }

  return {
    get: (path) => send("GET", path),
    post: (path, body) => send("POST", path, body),
    put: (path, body) => send("PUT", path, body),
    patch: (path, body) => send("PATCH", path, body),
    delete: (path) => send("DELETE", path),
  };
}
