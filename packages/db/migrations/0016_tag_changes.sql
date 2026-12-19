-- A card's tags are part of its board, so writes to card_tags notify the board_changes channel
-- as 0005's triggers do. Every board of a workspace shows the workspace's tags, so changes to a
-- tag notify each of them.
CREATE TRIGGER "card_tags_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "card_tags"
  FOR EACH ROW EXECUTE FUNCTION "notify_board_change"();
--> statement-breakpoint
CREATE FUNCTION "notify_tag_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed_row record;
  board_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    changed_row := OLD;
  ELSE
    changed_row := NEW;
  END IF;
  FOR board_id IN
    SELECT "boards"."id" FROM "boards" WHERE "boards"."workspace_id" = changed_row.workspace_id
  LOOP
    PERFORM pg_notify('board_changes', board_id::text);
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "tags_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "tags"
  FOR EACH ROW EXECUTE FUNCTION "notify_tag_change"();
