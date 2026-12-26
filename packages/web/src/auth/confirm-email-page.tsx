import { Link } from "@tanstack/react-router";
import { AUTH_LINK_CLASS, AuthPage } from "./auth-page";

/** The page a link to confirm an email leads to, once Better Auth has checked it. */
export const CONFIRM_EMAIL_PATH = "/confirm-email";

/** What the page's `change` says: an email change was approved from the current address. */
export const CHANGE_APPROVED = "approved";

/**
 * Where links that confirm an email send people back to, as a full URL. With `changeApproved`,
 * it is where approving an email change leads, which the API leaves out of the link that then
 * confirms the new address.
 */
export function confirmEmailUrl({
  changeApproved = false,
}: {
  changeApproved?: boolean;
} = {}): string {
  const url = `${window.location.origin}${CONFIRM_EMAIL_PATH}`;
  return changeApproved ? `${url}?change=${CHANGE_APPROVED}` : url;
}

/**
 * Says whether an emailed link confirmed the address, or approved changing it (`change`):
 * Better Auth sends people here, with an `error` when it didn't.
 */
export function ConfirmEmailPage({
  error,
  change,
}: {
  error: string | undefined;
  change?: string | undefined;
}) {
  const approving = change === CHANGE_APPROVED;
  const title = approving
    ? error === undefined
      ? "Change approved"
      : "Change not approved"
    : error === undefined
      ? "Email confirmed"
      : "Email not confirmed";
  return (
    <AuthPage title={title}>
      <p role={error === undefined ? "status" : "alert"} className="text-sm">
        {approving ? approvalText(error) : confirmationText(error)}
      </p>
      <Link to="/" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
        Open KanBranch
      </Link>
    </AuthPage>
  );
}

function confirmationText(error: string | undefined): string {
  if (error === undefined) {
    return "Thanks. Workspaces you were invited to are now on your home page, and people can add you to theirs.";
  }
  if (error === "INVALID_USER") {
    return "This link is for another account than the one signed in here. Sign out, then open it again.";
  }
  return "This link has expired or doesn't work anymore. Ask for a new one in Settings, in the menu under your name.";
}

function approvalText(error: string | undefined): string {
  if (error === undefined) {
    return "We emailed a link to your new address. Your email changes once you open it.";
  }
  if (error === "INVALID_USER") {
    return "This link is for another account than the one signed in here. Sign out, then open it again.";
  }
  return "This link has expired or doesn't work anymore. Change your email again in Settings, in the menu under your name.";
}
