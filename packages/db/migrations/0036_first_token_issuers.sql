-- An agent's first token was made with it, in the same transaction, so by who made the agent. Who
-- issued the others isn't known.
UPDATE "api_tokens" SET "created_by" = "agents"."created_by"
FROM "agents"
WHERE "agents"."user_id" = "api_tokens"."agent_id"
  AND "agents"."created_at" = "api_tokens"."created_at";
