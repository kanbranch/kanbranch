-- Writes to a board or to anything on it set the board's last_activity_at, and writes to a board
-- or to anything else of a workspace set the workspace's, so lists can put the latest active
-- first. Times only move forward, as a transaction that started earlier may commit later.

-- Existing rows start from what their timestamps tell.
UPDATE "boards" SET "last_activity_at" = greatest(
  "boards"."updated_at",
  (SELECT max("updated_at") FROM "board_columns" WHERE "board_columns"."board_id" = "boards"."id"),
  (SELECT max("updated_at") FROM "cards" WHERE "cards"."board_id" = "boards"."id"),
  (SELECT max("created_at") FROM "dependencies" WHERE "dependencies"."board_id" = "boards"."id"),
  (SELECT max("created_at") FROM "card_tags" WHERE "card_tags"."board_id" = "boards"."id")
);
--> statement-breakpoint
UPDATE "workspaces" SET "last_activity_at" = greatest(
  "workspaces"."updated_at",
  (SELECT max("last_activity_at") FROM "boards" WHERE "boards"."workspace_id" = "workspaces"."id"),
  (SELECT max("updated_at") FROM "tags" WHERE "tags"."workspace_id" = "workspaces"."id"),
  (
    SELECT max("updated_at") FROM "workspace_members"
    WHERE "workspace_members"."workspace_id" = "workspaces"."id"
  )
);
--> statement-breakpoint
-- A board or workspace another transaction holds is passed over rather than waited for: waiting
-- while holding the rows this one wrote could deadlock, and the other one is most likely writing
-- to it as well.
CREATE FUNCTION "note_board_activity"(active_board_id uuid) RETURNS void
LANGUAGE sql AS $$
  UPDATE "boards" SET "last_activity_at" = now()
  WHERE "id" = (
    SELECT "id" FROM "boards"
    WHERE "id" = active_board_id AND "last_activity_at" < now()
    FOR NO KEY UPDATE SKIP LOCKED
  );
$$;
--> statement-breakpoint
CREATE FUNCTION "note_workspace_activity"(active_workspace_id uuid) RETURNS void
LANGUAGE sql AS $$
  UPDATE "workspaces" SET "last_activity_at" = now()
  WHERE "id" = (
    SELECT "id" FROM "workspaces"
    WHERE "id" = active_workspace_id AND "last_activity_at" < now()
    FOR NO KEY UPDATE SKIP LOCKED
  );
$$;
--> statement-breakpoint
-- Changes to a board's or workspace's own row. An update that sets the time itself keeps it.
CREATE FUNCTION "touch_activity"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.last_activity_at = OLD.last_activity_at THEN
    NEW.last_activity_at := greatest(OLD.last_activity_at, now());
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "boards_touch_activity" BEFORE UPDATE ON "boards"
  FOR EACH ROW EXECUTE FUNCTION "touch_activity"();
--> statement-breakpoint
CREATE TRIGGER "workspaces_touch_activity" BEFORE UPDATE ON "workspaces"
  FOR EACH ROW EXECUTE FUNCTION "touch_activity"();
--> statement-breakpoint
-- Writes to rows that name their board.
CREATE FUNCTION "note_board_part_activity"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM "note_board_activity"(OLD.board_id);
  ELSE
    PERFORM "note_board_activity"(NEW.board_id);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "board_columns_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "board_columns"
  FOR EACH ROW EXECUTE FUNCTION "note_board_part_activity"();
--> statement-breakpoint
CREATE TRIGGER "cards_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "cards"
  FOR EACH ROW EXECUTE FUNCTION "note_board_part_activity"();
--> statement-breakpoint
CREATE TRIGGER "dependencies_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "dependencies"
  FOR EACH ROW EXECUTE FUNCTION "note_board_part_activity"();
--> statement-breakpoint
CREATE TRIGGER "card_tags_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "card_tags"
  FOR EACH ROW EXECUTE FUNCTION "note_board_part_activity"();
--> statement-breakpoint
-- Writes to rows that name their workspace, boards included, so a board's activity is its
-- workspace's too.
CREATE FUNCTION "note_workspace_part_activity"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM "note_workspace_activity"(OLD.workspace_id);
  ELSE
    PERFORM "note_workspace_activity"(NEW.workspace_id);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "boards_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "boards"
  FOR EACH ROW EXECUTE FUNCTION "note_workspace_part_activity"();
--> statement-breakpoint
CREATE TRIGGER "tags_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "tags"
  FOR EACH ROW EXECUTE FUNCTION "note_workspace_part_activity"();
--> statement-breakpoint
CREATE TRIGGER "workspace_members_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "workspace_members"
  FOR EACH ROW EXECUTE FUNCTION "note_workspace_part_activity"();
--> statement-breakpoint
-- Levels belong to their board's scale or to their workspace's.
CREATE FUNCTION "note_scale_activity"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed_row record;
  changed_scale record;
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
      -- Deleted with its scale, whose own trigger noted it.
      RETURN NULL;
    END IF;
  END IF;
  IF changed_scale.board_id IS NOT NULL THEN
    PERFORM "note_board_activity"(changed_scale.board_id);
  ELSE
    PERFORM "note_workspace_activity"(changed_scale.workspace_id);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "scales_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "scales"
  FOR EACH ROW EXECUTE FUNCTION "note_scale_activity"();
--> statement-breakpoint
CREATE TRIGGER "scale_levels_note_activity" AFTER INSERT OR UPDATE OR DELETE ON "scale_levels"
  FOR EACH ROW EXECUTE FUNCTION "note_scale_activity"();
