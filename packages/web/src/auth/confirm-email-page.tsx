import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { forgetViewer } from "@/api/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient, unwrapAuth } from "./auth-client";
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
 * the account the link is for. With `token`, from servers where people confirm their email before
 * they sign in, it asks for the password of the account of `email` to do both.
 */
export function ConfirmEmailPage({
  error,
  change,
  token,
  email,
}: {
  error?: string | undefined;
  change?: string | undefined;
  token?: string | undefined;
  email?: string | undefined;
}) {
  if (token !== undefined && email !== undefined) {
    return (
      <AuthPage title="Confirm your email">
        <ConfirmingSignIn token={token} email={email} />
      </AuthPage>
    );
  }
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

/** Signs in to the account of `email`, which with its link's `token` confirms the address. */
function ConfirmingSignIn({ token, email }: { token: string; email: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setPending(true);
    setError(undefined);
    try {
      await unwrapAuth(
        authClient.signIn.email({ email, password }, { headers: { "X-Email-Token": token } }),
      );
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
      return;
    }
    // Whatever is cached belonged to whoever used this tab before.
    forgetViewer(queryClient);
    toast.success("Email confirmed.");
    await navigate({ to: "/" });
  }

  return (
    <>
      <p className="text-sm">Sign in to confirm that this address is yours.</p>
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="confirm-email">Email</Label>
          <Input id="confirm-email" type="email" autoComplete="username" readOnly value={email} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="confirm-password">Password</Label>
          <Input
            id="confirm-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        {error !== undefined && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Confirming..." : "Confirm and sign in"}
        </Button>
      </form>
      <p className="text-muted-foreground text-sm">
        If you didn't create this account, someone else signed up with your address. Ignore the
        email, or{" "}
        <Link to="/forgot-password" className={AUTH_LINK_CLASS}>
          reset the password
        </Link>{" "}
        to make the account yours.
      </p>
    </>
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
  return "This link has expired or doesn't work anymore. Sign in, which may email you a new one. If not, ask for it in Settings, in the menu under your name.";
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
