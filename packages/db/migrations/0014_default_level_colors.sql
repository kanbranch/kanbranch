-- Priority levels that kept the names new workspaces start with get their colors, as new
-- workspaces do: Low stays gray, Medium turns yellow, High orange and Urgent red.
UPDATE "scale_levels" AS "level"
SET "color" = CASE lower("level"."name")
    WHEN 'medium' THEN 'yellow'::"level_color"
    WHEN 'high' THEN 'orange'::"level_color"
    WHEN 'urgent' THEN 'red'::"level_color"
  END
FROM "scales"
WHERE "scales"."id" = "level"."scale_id"
  AND "scales"."kind" = 'priority'
  AND lower("level"."name") IN ('medium', 'high', 'urgent');
