import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { WorkspaceRole } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { createApiToken } from "../api-tokens";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { type AppEnv, type Principal, principalOf } from "../principal";
import { createRouter, invalidField, notFound, problemContent } from "../problem";
import {
  type AgentResponse,
  agentRoleSchema,
  agentSchema,
  createdAgentSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  type IssuedApiTokenResponse,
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
import { deleteApiToken, insertApiToken, listApiTokens } from "../store/api-tokens";
import { findAuthors } from "../store/authors";
import { singleRow } from "../store/rows";
import { lockWorkspace } from "../store/workspaces";
import { assertCanManageRole, requireMemberManager, requireWorkspace } from "../workspace-access";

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
    "Only people who are owners or admins, and only with a role up to their own. The response is the only place the token appears.",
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
    409: problemContent(
      `The workspace has ${DEFAULT_LIMITS.agents} agents, the most it may unless the server sets another limit.`,
    ),
  },
});

const updateAgentRoute = createRoute({
  method: "patch",
  path: "/agents/{agentId}",
  tags,
  summary: "Rename an agent or change its role",
  description:
    "Only people who are owners or admins, for agents whose old and new roles are both up to their own.",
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
  description: "Only people who are owners or admins.",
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
    "Only people who are owners or admins. To replace a token without downtime, issue a new one, switch the agent to it, then revoke the old one.",
  request: {
    params: agentParams,
    body: jsonBody(z.strictObject({ expiresAt: tokenExpirySchema })),
  },
  responses: {
    201: jsonResponse("The token. This is the only place it appears.", issuedApiTokenSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow managing this agent."),
    404: problemContent("No such agent."),
    409: problemContent(
      `The agent has ${DEFAULT_LIMITS.tokens} tokens, the most it may unless the server sets another limit.`,
    ),
  },
});

const revokeTokenRoute = createRoute({
  method: "delete",
  path: "/agents/{agentId}/tokens/{tokenId}",
  tags,
  summary: "Revoke one of an agent's tokens",
  description:
    "Only people who are owners or admins. Requests with the token answer 401 from now on.",
  request: { params: tokenParams },
  responses: {
    204: { description: "The token no longer works." },
    403: problemContent("Your role does not allow managing this agent."),
    404: problemContent("No such agent or token."),
  },
});

export function agentRoutes({ db, limits }: { db: Database; limits: Limits }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(listAgentsRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const agents = await listAgents(db, workspaceId);
      return c.json({ items: await agentResponses(db, agents) }, 200);
    })
    .openapi(createAgentRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { name, role, tokenExpiresAt } = c.req.valid("json");
      const expiresAt = tokenExpiry(tokenExpiresAt, "tokenExpiresAt");
      const principal = principalOf(c);
      const created = await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireMemberManager(tx, workspaceId, principal);
        assertCanManageRole(workspace.role, role);
        assertRoomFor(limits, "agents", (await listAgents(tx, workspaceId)).length);
        const agent = await insertAgent(tx, {
          workspaceId,
          name,
          role,
          createdBy: principal.userId,
        });
        const token = await issueToken(tx, agent, expiresAt, principal);
        return { agent: await agentResponse(tx, agent), token };
      });
      return c.json(created, 201);
    })
    .openapi(updateAgentRoute, async (c) => {
      const { agentId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const changed = await manageAgent(
        db,
        agentId,
        principalOf(c),
        async (tx, agent, actorRole) => {
          if (changes.role !== undefined) {
            assertCanManageRole(actorRole, changes.role);
          }
          await updateAgent(tx, agentId, changes);
          return agentResponse(tx, {
            ...agent,
            name: changes.name ?? agent.name,
            role: changes.role ?? agent.role,
          });
        },
      );
      return c.json(changed, 200);
    })
    .openapi(deleteAgentRoute, async (c) => {
      const { agentId } = c.req.valid("param");
      await manageAgent(db, agentId, principalOf(c), async (tx) => {
        await deleteAgent(tx, agentId);
      });
      return c.body(null, 204);
    })
    .openapi(issueTokenRoute, async (c) => {
      const { agentId } = c.req.valid("param");
      const expiresAt = tokenExpiry(c.req.valid("json").expiresAt, "expiresAt");
      const principal = principalOf(c);
      const issued = await manageAgent(db, agentId, principal, async (tx, agent) => {
        assertRoomFor(limits, "tokens", (await listApiTokens(tx, [agentId])).length);
        return issueToken(tx, agent, expiresAt, principal);
      });
      return c.json(issued, 201);
    })
    .openapi(revokeTokenRoute, async (c) => {
      const { agentId, tokenId } = c.req.valid("param");
      await manageAgent(db, agentId, principalOf(c), async (tx) => {
        if (!(await deleteApiToken(tx, agentId, tokenId))) {
          throw notFound("API token", tokenId);
        }
      });
      return c.body(null, 204);
    });
}

/** The agents as the API shows them, with their tokens and who made both. */
async function agentResponses(db: Database, agents: readonly AgentRow[]): Promise<AgentResponse[]> {
  const tokens = await listApiTokens(
    db,
    agents.map((agent) => agent.id),
  );
  const authors = await findAuthors(
    db,
    [...agents, ...tokens].flatMap(({ createdBy }) => createdBy ?? []),
  );
  const tokensByAgent = Map.groupBy(tokens, (token) => token.agentId);
  return agents.map((agent) => toAgent(agent, tokensByAgent.get(agent.id) ?? [], authors));
}

async function agentResponse(db: Database, agent: AgentRow): Promise<AgentResponse> {
  return singleRow(await agentResponses(db, [agent]), "Agent response");
}

/**
 * Runs `work` in a transaction holding the agent's workspace lock, once the actor is shown to
 * be allowed to manage the agent. `work` gets the agent as read under the lock, and the
 * actor's role in its workspace.
 *
 * @throws ProblemError 404 when the agent is in none of the actor's workspaces, 403 when the
 *   actor is an agent or their role does not allow managing it.
 */
async function manageAgent<Result>(
  db: Database,
  agentId: string,
  actor: Principal,
  work: (tx: Database, agent: AgentRow, actorRole: WorkspaceRole) => Promise<Result>,
): Promise<Result> {
  return db.transaction(async (tx) => {
    const unlocked = await findAgent(tx, agentId, actor.userId);
    if (unlocked === undefined) {
      throw notFound("Agent", agentId);
    }
    await lockWorkspace(tx, unlocked.workspaceId);
    const workspace = await requireMemberManager(tx, unlocked.workspaceId, actor);
    const agent = await findAgent(tx, agentId, actor.userId);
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
 * Makes a token for the agent, issued by `issuer`, which stops working at `expiresAt` unless that
 * is null. Its secret is in the result and nowhere else.
 */
async function issueToken(
  db: Database,
  agent: AgentRow,
  expiresAt: Date | null,
  issuer: Principal,
): Promise<IssuedApiTokenResponse> {
  const { secret, hash, hint } = createApiToken();
  const token = await insertApiToken(db, {
    workspaceId: agent.workspaceId,
    agentId: agent.id,
    tokenHash: hash,
    hint,
    createdBy: issuer.userId,
    expiresAt,
  });
  const authors = await findAuthors(db, [issuer.userId]);
  return { ...toApiToken(token, authors), secret };
}
