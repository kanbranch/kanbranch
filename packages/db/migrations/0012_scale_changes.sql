-- Changes to the levels cards are rated on notify the board_changes channel with the id of each
-- board using them, as 0005 does for writes to a board: a board's own scale tells its board, and
-- a workspace's tells each of its boards that rates cards on it.
CREATE FUNCTION "notify_scale_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed_row record;
  changed_scale record;
  board_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    changed_row := OLD;
  ELSE
    changed_row := NEW;
  END IF;
  IF TG_TABLE_NAME = 'scales' THEN
    changed_scale := changed_row;
  ELSE
    SELECT * INTO changed_scale FROM "scales" WHERE "id" = changed_row.scale_id;
    IF NOT FOUND THEN
      -- Deleted with its scale, whose own trigger told the boards.
      RETURN NULL;
    END IF;
  END IF;
  IF changed_scale.board_id IS NOT NULL THEN
    PERFORM pg_notify('board_changes', changed_scale.board_id::text);
    RETURN NULL;
  END IF;
  FOR board_id IN
    SELECT "boards"."id" FROM "boards"
    WHERE "boards"."workspace_id" = changed_scale.workspace_id
      AND NOT EXISTS (
        SELECT 1 FROM "scales" AS "own"
        WHERE "own"."board_id" = "boards"."id" AND "own"."kind" = changed_scale.kind
      )
  LOOP
    PERFORM pg_notify('board_changes', board_id::text);
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "scales_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "scales"
  FOR EACH ROW EXECUTE FUNCTION "notify_scale_change"();
--> statement-breakpoint
CREATE TRIGGER "scale_levels_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "scale_levels"
  FOR EACH ROW EXECUTE FUNCTION "notify_scale_change"();
