-- People who signed up before KanBranch confirmed emails count as confirmed: workspace owners
-- only add people by a confirmed email, and these already use theirs. Agents have no real one.
UPDATE "users" SET "email_verified" = true
WHERE NOT EXISTS (SELECT 1 FROM "agents" WHERE "agents"."user_id" = "users"."id");
