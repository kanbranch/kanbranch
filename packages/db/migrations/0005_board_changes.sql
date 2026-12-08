-- Every write to a board notifies the board_changes channel with the board's id, so API
-- processes can tell the people watching it. Postgres delivers notifications on commit, and
-- only once per board and transaction however many rows changed.
CREATE FUNCTION "notify_board_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed_row record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    changed_row := OLD;
  ELSE
    changed_row := NEW;
  END IF;
  IF TG_TABLE_NAME = 'boards' THEN
    PERFORM pg_notify('board_changes', changed_row.id::text);
  ELSE
    PERFORM pg_notify('board_changes', changed_row.board_id::text);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "boards_notify_change" AFTER UPDATE OR DELETE ON "boards"
  FOR EACH ROW EXECUTE FUNCTION "notify_board_change"();
--> statement-breakpoint
CREATE TRIGGER "board_columns_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "board_columns"
  FOR EACH ROW EXECUTE FUNCTION "notify_board_change"();
--> statement-breakpoint
CREATE TRIGGER "cards_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "cards"
  FOR EACH ROW EXECUTE FUNCTION "notify_board_change"();
--> statement-breakpoint
CREATE TRIGGER "dependencies_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "dependencies"
  FOR EACH ROW EXECUTE FUNCTION "notify_board_change"();
