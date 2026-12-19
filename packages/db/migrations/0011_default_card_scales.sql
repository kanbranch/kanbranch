-- Gives the workspaces made before cards had priority and complexity the levels new workspaces
-- start with (core's DEFAULT_LEVELS), positioned as withSequentialPositions does.
WITH "new_scales" AS (
  INSERT INTO "scales" ("workspace_id", "kind")
  SELECT "workspaces"."id", "kinds"."kind"::"card_scale"
  FROM "workspaces" CROSS JOIN (VALUES ('priority'), ('complexity')) AS "kinds" ("kind")
  RETURNING "id", "workspace_id", "kind"
)
INSERT INTO "scale_levels" ("workspace_id", "scale_id", "name", "position")
SELECT "new_scales"."workspace_id", "new_scales"."id", "levels"."name", "levels"."position"
FROM "new_scales"
JOIN (VALUES
  ('priority', 'Low', 'a0'),
  ('priority', 'Medium', 'a1'),
  ('priority', 'High', 'a2'),
  ('priority', 'Urgent', 'a3'),
  ('complexity', 'XS', 'a0'),
  ('complexity', 'S', 'a1'),
  ('complexity', 'M', 'a2'),
  ('complexity', 'L', 'a3'),
  ('complexity', 'XL', 'a4')
) AS "levels" ("kind", "name", "position") ON "levels"."kind" = "new_scales"."kind"::text;
