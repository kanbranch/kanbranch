import { Link } from "@tanstack/react-router";
import { AUTH_LINK_CLASS, AuthPage } from "./auth-page";

/** The page a link to confirm an email leads to, once Better Auth has checked it. */
export const CONFIRM_EMAIL_PATH = "/confirm-email";

/** What the page's `change` says: an email change was approved from the current address. */
export const CHANGE_APPROVED = "approved";

/** The `error` when nobody is signed in where the link was opened. */
const SIGN_IN_FIRST = "SIGN_IN_FIRST";

const SIGN_IN_FIRST_TEXT =
  "Sign in to the account this link is for, then open it again. If you didn't create it, someone else signed up with your address: ignore the email, or reset the password to make the account yours.";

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
 * Better Auth sends people here, with an `error` when it didn't, as when nobody is signed in to
 * the account the link is for.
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
      {error === SIGN_IN_FIRST ? (
        <Link to="/sign-in" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
          Sign in
        </Link>
      ) : (
        <Link to="/" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
          Open KanBranch
        </Link>
      )}
    </AuthPage>
  );
}

function confirmationText(error: string | undefined): string {
  if (error === undefined) {
    return "Thanks. Workspaces you were invited to are now on your home page, and people can add you to theirs.";
  }
  if (error === SIGN_IN_FIRST) {
    return SIGN_IN_FIRST_TEXT;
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
  if (error === SIGN_IN_FIRST) {
    return "Sign in to the account whose email you are changing, then open the link again.";
  }
  if (error === "INVALID_USER") {
    return "This link is for another account than the one signed in here. Sign out, then open it again.";
  }
  return "This link has expired or doesn't work anymore. Change your email again in Settings, in the menu under your name.";
}
