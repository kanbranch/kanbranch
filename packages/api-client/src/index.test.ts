import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient, ensureOk, unwrap } from "./index";

function problem(status: number, detail: string): Response {
  return new Response(JSON.stringify({ type: "about:blank", title: "Error", status, detail }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

describe("createApiClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends an agent's token to the given origin", async () => {
    const requests: Request[] = [];
    const api = createApiClient({
      baseUrl: "https://kanbranch.example.com",
      token: "kb_secret",
      fetch: async (request) => {
        requests.push(request);
        return Response.json({ items: [] });
      },
    });

    expect(await unwrap(api.GET("/api/v1/workspaces"))).toEqual({ items: [] });
    expect(requests[0]?.url).toBe("https://kanbranch.example.com/api/v1/workspaces");
    expect(requests[0]?.headers.get("Authorization")).toBe("Bearer kb_secret");
  });

  it("uses the global fetch and no token by default, as the web app does", async () => {
    const fetchMock = vi.fn(async (_request: Request) => Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    // Browsers resolve the web app's relative paths; Node needs an origin.
    const api = createApiClient({ baseUrl: "http://127.0.0.1:5173" });

    await unwrap(api.GET("/api/v1/workspaces"));

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0].headers.has("Authorization")).toBe(false);
  });
});

describe("unwrap and ensureOk", () => {
  it("turn problem answers into ApiErrors carrying the problem", async () => {
    const api = createApiClient({
      baseUrl: "http://kanbranch.test",
      fetch: async () => problem(404, "Board 1 does not exist."),
    });

    const failure = unwrap(
      api.GET("/api/v1/boards/{boardId}", { params: { path: { boardId: "1" } } }),
    );
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({
      status: 404,
      message: "Board 1 does not exist.",
      problem: { detail: "Board 1 does not exist." },
    });
    await expect(
      ensureOk(api.DELETE("/api/v1/boards/{boardId}", { params: { path: { boardId: "1" } } })),
    ).rejects.toMatchObject({ status: 404 });
  });
});
