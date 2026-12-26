import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { hasPasswordQuery, sessionQuery, workspacesQuery } from "@/api/queries";
import { authClient, unwrapAuth } from "@/auth/auth-client";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/auth/auth-form";
import { emailPasswordLink } from "@/auth/password-reset-forms";
import { NameSetting } from "@/components/name-setting";
import { SettingRow } from "@/components/setting-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useReturnFocus } from "@/components/use-return-focus";

/** The viewer's name, as the people in their workspaces see it. */
export function AccountNameSetting() {
  const queryClient = useQueryClient();
  const { data: session } = useQuery(sessionQuery());

  if (!session) {
    return null;
  }

  async function rename(name: string): Promise<void> {
    await unwrapAuth(authClient.updateUser({ name }));
    // Member lists show it too.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: sessionQuery().queryKey }),
      queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey }),
    ]);
  }

  return (
    <NameSetting
      name={session.user.name}
      detail="How the people in your workspaces see you."
      onRename={rename}
    />
  );
}

/** Changes the viewer's password, or gives them one if they only sign in through a provider. */
export function PasswordSetting() {
  const { data: hasPassword } = useQuery(hasPasswordQuery());
  return hasPassword === false ? <NewPasswordSetting /> : <ChangePasswordSetting />;
}

/** A button that emails the viewer, who has no password, a link to set one. */
function NewPasswordSetting() {
  const { data: session } = useQuery(sessionQuery());
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  if (!session) {
    return null;
  }
  const { email } = session.user;

  async function sendLink(): Promise<void> {
    setState("sending");
    try {
      await emailPasswordLink(email);
      setState("sent");
    } catch (caught) {
      toast.error(errorMessage(caught));
      setState("idle");
    }
  }

  return (
    <SettingRow
      label="Password"
      detail="You have none. We can email you a link to set one, which signs you out everywhere."
    >
      {state === "sent" ? (
        <p role="status" className="text-muted-foreground">
          Sent. Check your email.
        </p>
      ) : (
        <Button variant="outline" disabled={state === "sending"} onClick={() => void sendLink()}>
          {state === "sending" ? "Sending..." : "Send link"}
        </Button>
      )}
    </SettingRow>
  );
}

/** A button that opens a form to change the viewer's password, which needs the current one. */
function ChangePasswordSetting() {
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState(false);
  const changeButton = useReturnFocus<HTMLButtonElement>(changing);

  return (
    <div className="flex flex-col gap-3">
      <SettingRow label="Password" detail="Changing it signs you out on your other devices.">
        {!changing && (
          <Button
            ref={changeButton}
            variant="outline"
            aria-label="Change password"
            onClick={() => {
              setChanged(false);
              setChanging(true);
            }}
          >
            Change
          </Button>
        )}
      </SettingRow>
      {changing && (
        <PasswordForm
          onDone={() => {
            setChanged(true);
            setChanging(false);
          }}
          onCancel={() => setChanging(false)}
        />
      )}
      {changed && (
        <p role="status" className="text-muted-foreground">
          Password changed.
        </p>
      )}
    </div>
  );
}

function PasswordForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const queryClient = useQueryClient();
  const formId = useId();
  const currentField = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    currentField.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      await unwrapAuth(
        authClient.changePassword({
          currentPassword: current,
          newPassword: next,
          revokeOtherSessions: true,
        }),
      );
      // Better Auth gave this browser a new session.
      await queryClient.invalidateQueries({ queryKey: sessionQuery().queryKey });
      onDone();
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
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
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-2">
          <Label htmlFor={`${formId}-current`}>Current password</Label>
          <Input
            ref={currentField}
            id={`${formId}-current`}
            type="password"
            required
            autoComplete="current-password"
            maxLength={MAX_PASSWORD_LENGTH}
            value={current}
            readOnly={saving}
            onChange={(event) => {
              setCurrent(event.target.value);
              setError(undefined);
            }}
          />
        </div>
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-2">
          <Label htmlFor={`${formId}-new`}>New password</Label>
          <Input
            id={`${formId}-new`}
            type="password"
            required
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={MAX_PASSWORD_LENGTH}
            value={next}
            readOnly={saving}
            aria-describedby={`${formId}-hint`}
            onChange={(event) => {
              setNext(event.target.value);
              setError(undefined);
            }}
          />
          <p id={`${formId}-hint`} className="text-muted-foreground text-xs">
            At least {MIN_PASSWORD_LENGTH} characters.
          </p>
        </div>
      </div>
      {error !== undefined && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Changing..." : "Change password"}
        </Button>
      </div>
    </form>
  );
}
