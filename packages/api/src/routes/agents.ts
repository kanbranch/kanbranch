import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { WorkspaceRole } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { createApiToken } from "../api-tokens";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, problemContent } from "../problem";
import {
  agentRoleSchema,
  agentSchema,
  createdAgentSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  issuedApiTokenSchema,
  jsonBody,
  jsonResponse,
  listOf,
  nameSchema,
  toAgent,
  toApiToken,
} from "../schemas";
import {
  type AgentRow,
  deleteAgent,
  findAgent,
  insertAgent,
  listAgents,
  updateAgent,
} from "../store/agents";
import {
  type ApiTokenRow,
  deleteApiToken,
  insertApiToken,
  listApiTokens,
} from "../store/api-tokens";
import { lockWorkspace } from "../store/workspaces";
import { assertCanManageRole, requireWorkspace } from "../workspace-access";

const tags = ["Agents"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const agentParams = z.object({ agentId: z.uuid() });
const tokenParams = z.object({ agentId: z.uuid(), tokenId: z.uuid() });
const tokenExpirySchema = z.iso.datetime().nullable().optional().openapi({
  description: "When the token stops working, a time to come. Null or left out, it never does.",
});

const listAgentsRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/agents",
  tags,
  summary: "List a workspace's agents and their tokens, oldest first",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The agents.", listOf(agentSchema)),
    404: problemContent("No such workspace."),
  },
});

const createAgentRoute = createRoute({
  method: "post",
  path: "/workspaces/{workspaceId}/agents",
  tags,
  summary: "Create an agent with its first token",
  description:
    "Owners and admins only, and only with a role up to their own. The response is the only place the token appears.",
  request: {
    params: workspaceParams,
    body: jsonBody(
      z.strictObject({
        name: nameSchema,
        role: agentRoleSchema,
        tokenExpiresAt: tokenExpirySchema,
      }),
    ),
  },
  responses: {
    201: jsonResponse("The new agent and its token.", createdAgentSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow giving this role."),
    404: problemContent("No such workspace."),
  },
});

const updateAgentRoute = createRoute({
  method: "patch",
  path: "/agents/{agentId}",
  tags,
  summary: "Rename an agent or change its role",
  description:
    "Owners and admins only, for agents whose old and new roles are both up to their own.",
  request: {
    params: agentParams,
    body: jsonBody(
      z
        .strictObject({ name: nameSchema.optional(), role: agentRoleSchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The changed agent.", agentSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow this change."),
    404: problemContent("No such agent."),
  },
});

const deleteAgentRoute = createRoute({
  method: "delete",
  path: "/agents/{agentId}",
  tags,
  summary: "Delete an agent, which revokes its tokens",
  description: "Owners and admins only.",
  request: { params: agentParams },
  responses: {
    204: { description: "The agent is gone." },
    403: problemContent("Your role does not allow managing this agent."),
    404: problemContent("No such agent."),
  },
});

const issueTokenRoute = createRoute({
  method: "post",
  path: "/agents/{agentId}/tokens",
  tags,
  summary: "Issue another token for an agent",
  description:
    "Owners and admins only. To replace a token without downtime, issue a new one, switch the agent to it, then revoke the old one.",
  request: {
    params: agentParams,
    body: jsonBody(z.strictObject({ expiresAt: tokenExpirySchema })),
  },
  responses: {
    201: jsonResponse("The token. This is the only place it appears.", issuedApiTokenSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow managing this agent."),
    404: problemContent("No such agent."),
  },
});

const revokeTokenRoute = createRoute({
  method: "delete",
  path: "/agents/{agentId}/tokens/{tokenId}",
  tags,
  summary: "Revoke one of an agent's tokens",
  description: "Owners and admins only. Requests with the token answer 401 from now on.",
  request: { params: tokenParams },
  responses: {
    204: { description: "The token no longer works." },
    403: problemContent("Your role does not allow managing this agent."),
    404: problemContent("No such agent or token."),
  },
});

export function agentRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(listAgentsRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const agents = await listAgents(db, workspaceId);
      const allTokens = await listApiTokens(
        db,
        agents.map((agent) => agent.id),
      );
      const tokens = Map.groupBy(allTokens, (token) => token.agentId);
      return c.json(
        { items: agents.map((agent) => toAgent(agent, tokens.get(agent.id) ?? [])) },
        200,
      );
    })
    .openapi(createAgentRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { name, role, tokenExpiresAt } = c.req.valid("json");
      const expiresAt = tokenExpiry(tokenExpiresAt, "tokenExpiresAt");
      const actorId = principalOf(c).userId;
      const created = await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireWorkspace(tx, workspaceId, actorId, "manageMembers");
        assertCanManageRole(workspace.role, role);
        const agent = await insertAgent(tx, { workspaceId, name, role, createdBy: actorId });
        return { agent, ...(await issueToken(tx, agent, expiresAt)) };
      });
      return c.json(
        {
          agent: toAgent(created.agent, [created.token]),
          token: { ...toApiToken(created.token), secret: created.secret },
        },
        201,
      );
    })
    .openapi(updateAgentRoute, async (c) => {
      const { agentId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const changed = await manageAgent(
        db,
        agentId,
        principalOf(c).userId,
        async (tx, agent, actorRole) => {
          if (changes.role !== undefined) {
            assertCanManageRole(actorRole, changes.role);
          }
          await updateAgent(tx, agentId, changes);
          return {
            agent: {
              ...agent,
              name: changes.name ?? agent.name,
              role: changes.role ?? agent.role,
            },
            tokens: await listApiTokens(tx, [agentId]),
          };
        },
      );
      return c.json(toAgent(changed.agent, changed.tokens), 200);
    })
    .openapi(deleteAgentRoute, async (c) => {
      const { agentId } = c.req.valid("param");
      await manageAgent(db, agentId, principalOf(c).userId, async (tx) => {
        await deleteAgent(tx, agentId);
      });
      return c.body(null, 204);
    })
    .openapi(issueTokenRoute, async (c) => {
      const { agentId } = c.req.valid("param");
      const expiresAt = tokenExpiry(c.req.valid("json").expiresAt, "expiresAt");
      const issued = await manageAgent(db, agentId, principalOf(c).userId, (tx, agent) =>
        issueToken(tx, agent, expiresAt),
      );
      return c.json({ ...toApiToken(issued.token), secret: issued.secret }, 201);
    })
    .openapi(revokeTokenRoute, async (c) => {
      const { agentId, tokenId } = c.req.valid("param");
      await manageAgent(db, agentId, principalOf(c).userId, async (tx) => {
        if (!(await deleteApiToken(tx, agentId, tokenId))) {
          throw notFound("API token", tokenId);
        }
      });
      return c.body(null, 204);
    });
}

/**
 * Runs `work` in a transaction holding the agent's workspace lock, once the actor is shown to
 * be allowed to manage the agent. `work` gets the agent as read under the lock, and the
 * actor's role in its workspace.
 *
 * @throws ProblemError 404 when the agent is in none of the actor's workspaces, 403 when the
 *   actor's role does not allow managing it.
 */
async function manageAgent<Result>(
  db: Database,
  agentId: string,
  actorId: string,
  work: (tx: Database, agent: AgentRow, actorRole: WorkspaceRole) => Promise<Result>,
): Promise<Result> {
  return db.transaction(async (tx) => {
    const unlocked = await findAgent(tx, agentId, actorId);
    if (unlocked === undefined) {
      throw notFound("Agent", agentId);
    }
    await lockWorkspace(tx, unlocked.workspaceId);
    const workspace = await requireWorkspace(tx, unlocked.workspaceId, actorId, "manageMembers");
    const agent = await findAgent(tx, agentId, actorId);
    if (agent === undefined) {
      throw notFound("Agent", agentId);
    }
    assertCanManageRole(workspace.role, agent.role);
    return work(tx, agent, workspace.role);
  });
}

/**
 * The expiry a request asked for, or null for none.
 *
 * @throws ProblemError 400 on `field` when the time has already passed.
 */
function tokenExpiry(requested: string | null | undefined, field: string): Date | null {
  if (requested === undefined || requested === null) {
    return null;
  }
  const expiresAt = new Date(requested);
  if (expiresAt.getTime() <= Date.now()) {
    throw invalidField(field, "Pick a time to come: this one has passed.");
  }
  return expiresAt;
}

/**
 * Makes a token for the agent, which stops working at `expiresAt` unless that is null. Its
 * secret is in the result and nowhere else.
 */
async function issueToken(
  db: Database,
  agent: AgentRow,
  expiresAt: Date | null,
): Promise<{ token: ApiTokenRow; secret: string }> {
  const { secret, hash, hint } = createApiToken();
  const token = await insertApiToken(db, {
    workspaceId: agent.workspaceId,
    agentId: agent.id,
    tokenHash: hash,
    hint,
    expiresAt,
  });
  return { token, secret };
}
