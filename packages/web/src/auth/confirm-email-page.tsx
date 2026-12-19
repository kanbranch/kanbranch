import { Link } from "@tanstack/react-router";
import { AUTH_LINK_CLASS, AuthPage } from "./auth-page";

/** The page a link to confirm an email leads to, once Better Auth has checked it. */
export const CONFIRM_EMAIL_PATH = "/confirm-email";

/** Where links that confirm an email send people back to, as a full URL. */
export function confirmEmailUrl(): string {
  return `${window.location.origin}${CONFIRM_EMAIL_PATH}`;
}

/**
 * Says whether an emailed link confirmed the address: Better Auth sends people here, with an
 * `error` when it didn't.
 */
export function ConfirmEmailPage({ error }: { error: string | undefined }) {
  return (
    <AuthPage title={error === undefined ? "Email confirmed" : "Email not confirmed"}>
      <p role={error === undefined ? "status" : "alert"} className="text-sm">
        {confirmationText(error)}
      </p>
      <Link to="/" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
        Open KanBranch
      </Link>
    </AuthPage>
  );
}

function confirmationText(error: string | undefined): string {
  if (error === undefined) {
    return "Thanks. People can now add you to their workspaces.";
  }
  if (error === "INVALID_USER") {
    return "This link is for another account than the one signed in here. Sign out, then open it again.";
  }
  return "This link has expired or doesn't work anymore. Ask for a new one in Settings, in the menu under your name.";
}
