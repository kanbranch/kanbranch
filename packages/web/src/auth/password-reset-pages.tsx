import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { forgetViewer } from "@/api/queries";
import { EmailLink, useSupportEmail } from "@/components/support-email";
import { AUTH_LINK_CLASS, AuthPage } from "./auth-page";
import { ForgotPasswordForm, NewPasswordForm } from "./password-reset-forms";

/** Where people who forgot their password ask for a link to choose a new one. */
export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | undefined>(undefined);
  const supportEmail = useSupportEmail();

  return (
    <AuthPage title="Reset your password">
      {sentTo === undefined ? (
        <>
          <p className="text-muted-foreground text-sm">
            Enter your account's email, and we'll send it a link to choose a new password.
          </p>
          <ForgotPasswordForm onSent={setSentTo} />
        </>
      ) : (
        <p role="status" className="text-sm">
          If {sentTo} has an account here, a link to choose a new password is on its way. It works
          for an hour. No email?{" "}
          {supportEmail === undefined ? (
            "Ask whoever runs this KanBranch."
          ) : (
            <>
              Write to <EmailLink address={supportEmail} />.
            </>
          )}
        </p>
      )}
      <Link to="/sign-in" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
        Back to sign in
      </Link>
    </AuthPage>
  );
}

/**
 * Where an emailed reset link leads: Better Auth sends people here with its `token`, or with
 * an `error` when the link has expired.
 */
export function ResetPasswordPage({
  token,
  error,
}: {
  token: string | undefined;
  error: string | undefined;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [expired, setExpired] = useState(error !== undefined);

  async function changed(): Promise<void> {
    // Changing the password signed the account out everywhere, this tab included.
    forgetViewer(queryClient);
    toast.success("Your password is changed. Sign in with it.");
    await navigate({ to: "/sign-in" });
  }

  return (
    <AuthPage title="Choose a new password">
      {expired || token === undefined ? (
        <p role="alert" className="text-sm">
          This link has expired or was used already.{" "}
          <Link to="/forgot-password" className={AUTH_LINK_CLASS}>
            Ask for a new one
          </Link>
          .
        </p>
      ) : (
        <NewPasswordForm token={token} onChanged={changed} onExpired={() => setExpired(true)} />
      )}
    </AuthPage>
  );
}
