import { useQuery } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { sessionQuery } from "@/api/queries";
import { authClient, unwrapAuth } from "@/auth/auth-client";
import { confirmEmailUrl } from "@/auth/confirm-email-page";
import { SettingRow } from "@/components/setting-row";
import { Button } from "@/components/ui/button";

/**
 * The viewer's email and whether it is confirmed, which others need before they can add them to
 * a workspace. Until it is, a button emails a new link.
 */
export function EmailSetting() {
  const { data: session } = useQuery(sessionQuery());
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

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
    <SettingRow
      label="Email"
      detail={
        emailVerified
          ? email
          : `${email}, not confirmed yet. People can add you to their workspaces once it is.`
      }
    >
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
        <Button variant="outline" disabled={state === "sending"} onClick={() => void sendLink()}>
          {state === "sending" ? "Sending..." : "Send a new link"}
        </Button>
      )}
    </SettingRow>
  );
}
