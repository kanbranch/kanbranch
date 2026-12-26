import { z } from "@hono/zod-openapi";
import { beforeAll, describe, expect, it } from "vitest";
import { API_PREFIX } from "./app";
import type { InProcessClient, InProcessResponse } from "./in-process-client";
import { servedOpenApiDocument } from "./openapi-file";
import {
  addAgent,
  hasTestDatabase,
  seedBoard,
  seedCards,
  testEmail,
  useRollbackClient,
} from "./testing";

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
type Method = (typeof METHODS)[number];

interface Operation {
  readonly method: Method;
  /** Relative to `/api/v1`, with `{param}` placeholders. */
  readonly path: string;
  readonly hasBody: boolean;
  /** Whether the document says it needs neither a session nor a token. */
  readonly isPublic: boolean;
}

const documentSchema = z.object({
  paths: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        requestBody: z.unknown().optional(),
        security: z.array(z.unknown()).optional(),
      }),
    ),
  ),
});

/** Every operation under `/api/v1` the served OpenAPI document lists. */
async function apiOperations(): Promise<Operation[]> {
  const { paths } = documentSchema.parse(await servedOpenApiDocument());
  return Object.entries(paths).flatMap(([path, item]) =>
    !path.startsWith(API_PREFIX)
      ? []
      : METHODS.filter((method) => item[method] !== undefined).map((method) => ({
          method,
          path: path.slice(API_PREFIX.length),
          hasBody: item[method]?.requestBody !== undefined,
          isPublic: item[method]?.security?.length === 0,
        })),
  );
}

function send(
  client: InProcessClient,
  method: Method,
  path: string,
  body: unknown,
): Promise<InProcessResponse<unknown>> {
  switch (method) {
    case "get":
      return client.get(path);
    case "delete":
      return client.delete(path);
    default:
      return client[method](path, body);
  }
}

function fillPath(path: string, params: Readonly<Record<string, string>>): string {
  return path.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    if (value === undefined) {
      throw new Error(`No value for {${name}} in ${path}; add one to this test.`);
    }
    return value;
  });
}

const key = ({ method, path }: Operation) => `${method.toUpperCase()} ${path}`;

/** Routes with a path parameter that name only something of the caller's own account. */
const ACCOUNT_ROUTES = ["PUT /preferences/{name}"];

describe.skipIf(!hasTestDatabase)("access", () => {
  const withClient = useRollbackClient();
  let operations: Operation[];

  beforeAll(async () => {
    operations = await apiOperations();
  });

  it("answers 401 on every route without a session, but for the public ones", async () => {
    await withClient(async (_client, { anonymous }) => {
      const anyId = "01900000-0000-7000-8000-000000000000";
      const statuses: Record<string, number> = {};
      for (const operation of operations) {
        const path = operation.path.replace(/\{\w+\}/g, anyId);
        statuses[key(operation)] = (await send(anonymous, operation.method, path, {})).status;
      }

      expect(operations.length).toBeGreaterThan(15);
      expect(operations.filter((op) => op.isPublic).map(key)).toEqual(["GET /about"]);
      expect(statuses).toEqual(
        Object.fromEntries(operations.map((op) => [key(op), op.isPublic ? 200 : 401])),
      );
    });
  });

  it("answers 404 on every route that names a workspace the caller is not a member of", async () => {
    await withClient(async (ada, { signUp, withToken }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);
      const [todo, , done] = columnIds;
      const [first = "", second = ""] = await seedCards(ada, boardId, todo, ["First", "Second"]);
      await ada.put(`/cards/${second}/prerequisites/${first}`);
      const agent = await addAgent(ada, workspaceId, "member");
      const scales = await ada.get<{ items: { id: string; levels: { id: string }[] }[] }>(
        `/workspaces/${workspaceId}/scales`,
      );
      const [scale] = scales.body.items;
      const tag = await ada.post<{ id: string }>(`/workspaces/${workspaceId}/tags`, {
        name: "bug",
      });
      const savedTree = await ada.post<{ id: string }>(`/boards/${boardId}/saved-trees`, {
        name: "Mine",
        spots: {},
        groups: [],
      });
      const invitation = await ada.post<{ id: string }>(`/workspaces/${workspaceId}/members`, {
        email: testEmail("invited"),
        role: "member",
      });
      const params = {
        workspaceId,
        boardId,
        columnId: todo,
        cardId: second,
        number: "1",
        prerequisiteId: first,
        userId: ada.userId,
        agentId: agent.agentId,
        tokenId: agent.tokenId,
        scaleId: scale?.id ?? "",
        levelId: scale?.levels[0]?.id ?? "",
        kind: "priority",
        tagId: tag.body.id,
        savedTreeId: savedTree.body.id,
        invitationId: invitation.body.id,
        name: "order",
      };
      const bob = await signUp("Bob");
      /** Valid bodies, so a 404 can't hide behind a 400. */
      const bodies: Record<string, unknown> = {
        "PATCH /workspaces/{workspaceId}": { name: "Taken" },
        "POST /workspaces/{workspaceId}/boards": { name: "Intruder" },
        "POST /workspaces/{workspaceId}/members": { email: bob.email, role: "owner" },
        "PATCH /workspaces/{workspaceId}/members/{userId}": { role: "member" },
        "PATCH /workspaces/{workspaceId}/invitations/{invitationId}": { role: "admin" },
        "POST /workspaces/{workspaceId}/agents": { name: "Intruder", role: "member" },
        "PATCH /agents/{agentId}": { name: "Taken" },
        "POST /agents/{agentId}/tokens": {},
        "PATCH /boards/{boardId}": { name: "Taken" },
        "POST /boards/{boardId}/columns": { name: "Intruder", category: "active" },
        "POST /boards/{boardId}/cards": { title: "Intruder", columnId: todo },
        "PATCH /columns/{columnId}": { name: "Taken" },
        "POST /columns/{columnId}/move": {},
        "PATCH /cards/{cardId}": { title: "Taken" },
        "POST /cards/{cardId}/move": { columnId: done },
        "PUT /boards/{boardId}/tree-spots": { spots: [{ cardId: second, spot: null }] },
        "POST /boards/{boardId}/saved-trees": { name: "Intruder", spots: {}, groups: [] },
        "PATCH /saved-trees/{savedTreeId}": { name: "Taken" },
        "PUT /columns/{columnId}/card-order": { cardIds: [second] },
        "POST /scales/{scaleId}/levels": { name: "Intruder" },
        "PATCH /levels/{levelId}": { name: "Taken" },
        "POST /levels/{levelId}/move": {},
        "POST /workspaces/{workspaceId}/tags": { name: "Intruder" },
        "PATCH /tags/{tagId}": { name: "Taken" },
        "PUT /workspaces/{workspaceId}/preferences/{name}": { value: "Intruder" },
        "PUT /boards/{boardId}/preferences/{name}": { value: "Intruder" },
      };
      const snapshot = async () => [
        await ada.get(`/workspaces/${workspaceId}`),
        await ada.get(`/workspaces/${workspaceId}/members`),
        await ada.get(`/workspaces/${workspaceId}/invitations`),
        await ada.get(`/workspaces/${workspaceId}/agents`),
        await ada.get(`/boards/${boardId}`),
        await ada.get(`/workspaces/${workspaceId}/scales`),
        await ada.get(`/workspaces/${workspaceId}/tags`),
        await ada.get(`/boards/${boardId}/saved-trees`),
      ];
      const before = await snapshot();

      const bobWorkspace = (await bob.post<{ id: string }>("/workspaces", { name: "Bob's" })).body;
      const bobAgent = withToken((await addAgent(bob, bobWorkspace.id, "admin")).secret);
      const scoped = operations.filter(
        (operation) => operation.path.includes("{") && !ACCOUNT_ROUTES.includes(key(operation)),
      );
      for (const [name, outsider] of [
        ["Bob", bob],
        ["Bob's agent", bobAgent],
      ] as const) {
        const statuses: Record<string, number> = {};
        for (const operation of scoped) {
          if (operation.hasBody && !(key(operation) in bodies)) {
            throw new Error(`Add a valid body for ${key(operation)} to this test.`);
          }
          const path = fillPath(operation.path, params);
          statuses[key(operation)] = (
            await send(outsider, operation.method, path, bodies[key(operation)])
          ).status;
        }
        expect(statuses, name).toEqual(Object.fromEntries(scoped.map((op) => [key(op), 404])));
      }

      expect(await snapshot()).toEqual(before);
    });
  });

  it("keeps cards and columns of another workspace out of a user's own board", async () => {
    await withClient(async (ada, { signUp }) => {
      const adaBoard = await seedBoard(ada, "Ada's");
      const [adaCard = ""] = await seedCards(ada, adaBoard.boardId, adaBoard.columnIds[0], ["A"]);
      const bob = await signUp("Bob");
      const bobBoard = await seedBoard(bob, "Bob's");
      const [bobCard = ""] = await seedCards(bob, bobBoard.boardId, bobBoard.columnIds[0], ["B"]);

      const card = await bob.post(`/boards/${bobBoard.boardId}/cards`, {
        title: "Smuggled",
        columnId: adaBoard.columnIds[0],
      });
      expect(card.status).toBe(400);
      const move = await bob.post(`/cards/${bobCard}/move`, { columnId: adaBoard.columnIds[1] });
      expect(move.status).toBe(400);
      const link = await bob.put(`/cards/${bobCard}/prerequisites/${adaCard}`);
      expect(link.status).toBe(400);
    });
  });
});
