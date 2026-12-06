import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOutIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { sessionQuery } from "@/api/queries";
import { Button } from "@/components/ui/button";
import { authClient, unwrapAuth } from "./auth-client";

/** Who is signed in, and a way to sign out. */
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
      toast.error("Could not sign out.", {
        description: error instanceof Error ? error.message : String(error),
      });
      setPending(false);
    }
  }

  if (!session.data) {
    return null;
  }
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="text-muted-foreground">{session.data.user.name}</span>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => void signOut()}>
        <LogOutIcon data-icon="inline-start" aria-hidden />
        Sign out
      </Button>
    </div>
  );
}
