-- The people invited to a workspace show on its pages, so changes to them notify as 0020's do.
CREATE TRIGGER "invitations_notify_change" AFTER INSERT OR UPDATE OR DELETE ON "invitations"
  FOR EACH ROW EXECUTE FUNCTION "notify_workspace_change"();
