import { type FormEvent, useState } from "react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient, unwrapAuth } from "./auth-client";
import { confirmEmailUrl } from "./confirm-email-page";

export type AuthMode = "sign-in" | "sign-up";

/** Better Auth's default bounds for a password. */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const SUBMIT_TEXT: Record<AuthMode, { idle: string; pending: string }> = {
  "sign-in": { idle: "Sign in", pending: "Signing in..." },
  "sign-up": { idle: "Create account", pending: "Creating account..." },
};

/**
 * Signs in with an email and a password, or signs up with a name too, which emails a link to
 * confirm the address. From an invitation, `email` fills its field in, and `invitation` is its
 * code, which some servers ask for. Better Auth sets the session cookie; `onSignedIn` runs once it
 * has, or `onConfirmationSent` after a sign-up on servers where people confirm their email first.
 */
export function AuthForm({
  mode,
  email,
  invitation,
  onSignedIn,
  onConfirmationSent,
}: {
  mode: AuthMode;
  email?: string | undefined;
  invitation?: string | undefined;
  onSignedIn: () => Promise<void> | void;
  onConfirmationSent: (email: string) => void;
}) {
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = fieldValue(form, "email");
    const password = fieldValue(form, "password");
    setPending(true);
    setError(undefined);
    try {
      if (mode === "sign-in") {
        await unwrapAuth(authClient.signIn.email({ email, password }));
      } else {
        const name = fieldValue(form, "name");
        const signedUp = await unwrapAuth(
          authClient.signUp.email(
            { name, email, password, callbackURL: confirmEmailUrl() },
            invitation === undefined ? {} : { headers: { "X-Invitation": invitation } },
          ),
        );
        if (!signedUp?.token) {
          onConfirmationSent(email);
          return;
        }
      }
      await onSignedIn();
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      {mode === "sign-up" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="auth-name">Name</Label>
          <Input id="auth-name" name="name" autoComplete="name" required maxLength={200} />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="auth-email">Email</Label>
        <Input
          id="auth-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={email}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="auth-password">Password</Label>
        <Input
          id="auth-password"
          name="password"
          type="password"
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          required
          minLength={mode === "sign-up" ? MIN_PASSWORD_LENGTH : undefined}
          maxLength={MAX_PASSWORD_LENGTH}
        />
        {mode === "sign-up" && (
          <p className="text-muted-foreground text-xs">
            At least {MIN_PASSWORD_LENGTH} characters.
          </p>
        )}
      </div>
      {error !== undefined && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? SUBMIT_TEXT[mode].pending : SUBMIT_TEXT[mode].idle}
      </Button>
    </form>
  );
}

/** The text a form's field named `name` holds, or "" without one. */
export function fieldValue(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
