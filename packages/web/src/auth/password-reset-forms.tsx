import { type FormEvent, useState } from "react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthError, authClient, unwrapAuth } from "./auth-client";
import { fieldValue, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./auth-form";

/** The page an emailed reset link leads to, with its token. */
export const RESET_PASSWORD_PATH = "/reset-password";

/** Emails `email` a link to the page that sets a password, if it has an account. */
export async function emailPasswordLink(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}${RESET_PASSWORD_PATH}`;
  await unwrapAuth(authClient.requestPasswordReset({ email, redirectTo }));
}

/**
 * Asks for a link to reset the password of an email's account. Better Auth answers the same
 * whether or not the email has one, so `onSent` runs either way.
 */
export function ForgotPasswordForm({ onSent }: { onSent: (email: string) => void }) {
  const { error, pending, run } = useAuthCall();

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const email = fieldValue(new FormData(event.currentTarget), "email");
    void run(async () => {
      await emailPasswordLink(email);
      onSent(email);
    });
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reset-email">Email</Label>
        <Input id="reset-email" name="email" type="email" autoComplete="email" required />
      </div>
      <FormError error={error} />
      <Button type="submit" disabled={pending}>
        {pending ? "Sending..." : "Send link"}
      </Button>
    </form>
  );
}

/**
 * Sets a new password with the token of an emailed link. `onExpired` runs when Better Auth
 * refuses the token: it was used already, or is too old.
 */
export function NewPasswordForm({
  token,
  onChanged,
  onExpired,
}: {
  token: string;
  onChanged: () => Promise<void> | void;
  onExpired: () => void;
}) {
  const { error, pending, run } = useAuthCall();

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const newPassword = fieldValue(new FormData(event.currentTarget), "password");
    void run(async () => {
      try {
        await unwrapAuth(authClient.resetPassword({ newPassword, token }));
      } catch (caught) {
        if (caught instanceof AuthError && caught.code === "INVALID_TOKEN") {
          onExpired();
          return;
        }
        throw caught;
      }
      await onChanged();
    });
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reset-password">New password</Label>
        <Input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={MAX_PASSWORD_LENGTH}
        />
        <p className="text-muted-foreground text-xs">At least {MIN_PASSWORD_LENGTH} characters.</p>
      </div>
      <FormError error={error} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Set password"}
      </Button>
    </form>
  );
}

/** Runs a form's call, showing it as pending, and its failure as the form's error. */
function useAuthCall() {
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  async function run(call: () => Promise<void>): Promise<void> {
    setPending(true);
    setError(undefined);
    try {
      await call();
    } catch (caught) {
      setError(errorMessage(caught));
    }
    setPending(false);
  }

  return { error, pending, run };
}

function FormError({ error }: { error: string | undefined }) {
  return (
    error !== undefined && (
      <p role="alert" className="text-destructive text-sm">
        {error}
      </p>
    )
  );
}
