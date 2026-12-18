-- Numbers the cards made before cards had numbers, in each workspace in the order they were made,
-- and starts each workspace's counter after its last one.
UPDATE "cards" SET "number" = "numbered"."number"
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "workspace_id" ORDER BY "created_at", "id") AS "number"
  FROM "cards"
) AS "numbered"
WHERE "cards"."id" = "numbered"."id";
--> statement-breakpoint
UPDATE "workspaces" SET "last_card_number" = "counted"."last_number"
FROM (
  SELECT "workspace_id", max("number") AS "last_number" FROM "cards" GROUP BY "workspace_id"
) AS "counted"
WHERE "workspaces"."id" = "counted"."workspace_id";
