import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOutIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { sessionQuery } from "@/api/queries";
import { Button } from "@/components/ui/button";
import { authClient, unwrapAuth } from "./auth-client";

/** Who is signed in, and a way to sign out. On phones it shrinks to the sign-out icon. */
export function AccountMenu() {
  const session = useQuery(sessionQuery());
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function signOut(): Promise<void> {
    setPending(true);
    try {
      await unwrapAuth(authClient.signOut());
      queryClient.clear();
      await navigate({ to: "/sign-in", search: { redirect: undefined } });
    } catch (error) {
      toast.error("Could not sign out.", { description: errorMessage(error) });
      setPending(false);
    }
  }

  if (!session.data) {
    return null;
  }
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="hidden text-muted-foreground sm:inline">{session.data.user.name}</span>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => void signOut()}>
        <LogOutIcon data-icon="inline-start" aria-hidden />
        <span className="sr-only sm:not-sr-only">Sign out</span>
      </Button>
    </div>
  );
}
