import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { sessionQuery } from "@/api/queries";
import { authClient, unwrapAuth } from "@/auth/auth-client";
import { confirmEmailUrl } from "@/auth/confirm-email-page";
import { SettingRow } from "@/components/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useReturnFocus } from "@/components/use-return-focus";

/**
 * The viewer's email and whether it is confirmed, which others need before they can add them to
 * a workspace. Until it is, a button emails a new link. Another changes it: a confirmed email
 * changes once a link sent to it approves the change and a link sent to the new address
 * confirms it, an unconfirmed one at once.
 */
export function EmailSetting() {
  const { data: session } = useQuery(sessionQuery());
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState<string | undefined>(undefined);
  const changeButton = useReturnFocus<HTMLButtonElement>(changing);

  if (!session) {
    return null;
  }
  const { email, emailVerified } = session.user;

  async function sendLink(): Promise<void> {
    setState("sending");
    try {
      await unwrapAuth(authClient.sendVerificationEmail({ email, callbackURL: confirmEmailUrl() }));
      setState("sent");
    } catch (caught) {
      toast.error(errorMessage(caught));
      setState("idle");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <SettingRow
        label="Email"
        detail={
          emailVerified
            ? email
            : `${email}, not confirmed yet. People can add you to their workspaces once it is.`
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          {emailVerified ? (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <CheckIcon aria-hidden className="size-4" />
              Confirmed
            </p>
          ) : state === "sent" ? (
            <p role="status" className="text-muted-foreground">
              Sent. Check your email.
            </p>
          ) : (
            <Button
              variant="outline"
              disabled={state === "sending"}
              onClick={() => void sendLink()}
            >
              {state === "sending" ? "Sending..." : "Send a new link"}
            </Button>
          )}
          {!changing && (
            <Button
              ref={changeButton}
              variant="outline"
              aria-label="Change email"
              onClick={() => {
                setChanged(undefined);
                setChanging(true);
              }}
            >
              Change
            </Button>
          )}
        </div>
      </SettingRow>
      {changing && (
        <EmailChangeForm
          email={email}
          emailVerified={emailVerified}
          onDone={(newEmail) => {
            setChanged(newEmail);
            setState("idle");
            setChanging(false);
          }}
          onCancel={() => setChanging(false)}
        />
      )}
      {changed !== undefined && (
        <p role="status" className="text-muted-foreground">
          {emailVerified
            ? `Check ${email} to approve the change. We'll then email ${changed} a link, and your email changes once you open it.`
            : `Sent a link to ${changed} to confirm it.`}
        </p>
      )}
    </div>
  );
}

/**
 * Asks for a new email. A confirmed `email` stays until the change is approved and confirmed
 * from emailed links, which lead back to the confirmation page saying so; an unconfirmed one
 * changes at once, and the session is fetched again.
 */
function EmailChangeForm({
  email,
  emailVerified,
  onDone,
  onCancel,
}: {
  email: string;
  emailVerified: boolean;
  onDone: (newEmail: string) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const fieldId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [newEmail, setNewEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    field.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const typed = newEmail.trim();
    if (sending || typed === "") {
      return;
    }
    if (typed.toLowerCase() === email.toLowerCase()) {
      setError("That is your email already.");
      return;
    }
    setSending(true);
    try {
      await unwrapAuth(
        authClient.changeEmail({
          newEmail: typed,
          callbackURL: confirmEmailUrl({ changeApproved: emailVerified }),
        }),
      );
      await queryClient.invalidateQueries({ queryKey: sessionQuery().queryKey });
      onDone(typed);
    } catch (caught) {
      setError(errorMessage(caught));
      setSending(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => void submit(event)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          // Only the change is dropped; the next Escape closes the window.
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <Label htmlFor={fieldId}>New email</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          ref={field}
          id={fieldId}
          type="email"
          required
          autoComplete="email"
          value={newEmail}
          readOnly={sending}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${fieldId}-error`}
          onChange={(event) => {
            setNewEmail(event.target.value);
            setError(undefined);
          }}
          className="min-w-0 flex-1 basis-48"
        />
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={sending}>
          {sending ? "Sending..." : "Send link"}
        </Button>
      </div>
      {error !== undefined && (
        <p id={`${fieldId}-error`} role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </form>
  );
}
