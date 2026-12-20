-- Writes to a workspace or to what its pages show notify the workspace_changes channel with the
-- workspace's id, as 0005 does for boards: its name, members, agents and their tokens, boards,
-- and their columns and cards, which boards are listed with, its tags and its levels. Who
-- belongs to a workspace also notifies membership_changes with the user's id, so the list of
-- workspaces each person sees can follow.
CREATE FUNCTION "notify_workspace_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  changed_row record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    changed_row := OLD;
  ELSE
    changed_row := NEW;
  END IF;
  IF TG_TABLE_NAME = 'workspaces' THEN
    PERFORM pg_notify('workspace_changes', changed_row.id::text);
  ELSE
    PERFORM pg_notify('workspace_changes', changed_row.workspace_id::text);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "workspaces_notify_change" AFTER UPDATE OR DELETE ON "workspaces"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "workspace_members_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "workspace_members"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "agents_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "agents"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
-- Not on updates, which only note when a token was last used, up to once a minute.
CREATE TRIGGER "api_tokens_notify_change" AFTER INSERT OR DELETE ON "api_tokens"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "boards_notify_workspace_change" AFTER INSERT OR UPDATE OR DELETE ON "boards"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "board_columns_notify_workspace_change" AFTER INSERT OR UPDATE OR DELETE ON "board_columns"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "cards_notify_workspace_change" AFTER INSERT OR UPDATE OR DELETE ON "cards"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "tags_notify_workspace_change" AFTER INSERT OR UPDATE OR DELETE ON "tags"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "scales_notify_workspace_change" AFTER INSERT OR UPDATE OR DELETE ON "scales"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
CREATE TRIGGER "scale_levels_notify_workspace_change" AFTER INSERT OR UPDATE OR DELETE ON "scale_levels"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
--> statement-breakpoint
-- Members are listed by name and email.
CREATE FUNCTION "notify_member_workspaces"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  member_workspace_id uuid;
BEGIN
  FOR member_workspace_id IN
    SELECT "workspace_members"."workspace_id" FROM "workspace_members"
    WHERE "workspace_members"."user_id" = NEW.id
  LOOP
    PERFORM pg_notify('workspace_changes', member_workspace_id::text);
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "users_notify_workspaces" AFTER UPDATE OF "name", "email" ON "users"
  FOR EACH ROW
  WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.email IS DISTINCT FROM NEW.email)
  EXECUTE FUNCTION "notify_member_workspaces"();
--> statement-breakpoint
CREATE FUNCTION "notify_membership_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM pg_notify('membership_changes', OLD.user_id::text);
  ELSE
    PERFORM pg_notify('membership_changes', NEW.user_id::text);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "workspace_members_notify_membership" AFTER INSERT OR DELETE ON "workspace_members"
  FOR EACH ROW EXECUTE FUNCTION "notify_membership_change"();
