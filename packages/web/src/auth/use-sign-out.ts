import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { forgetViewer, sessionQuery } from "@/api/queries";
import { authClient, unwrapAuth } from "./auth-client";

/** Signs the viewer out and leads to the sign-in page, saying so when it fails. */
export function useSignOut(): { signOut: () => Promise<void>; pending: boolean } {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function signOut(): Promise<void> {
    setPending(true);
    try {
      await unwrapAuth(authClient.signOut());
      queryClient.setQueryData(sessionQuery().queryKey, null);
      await navigate({ to: "/sign-in", search: { redirect: undefined } });
      // Only once no page shows what is cached, or it would be fetched again without a session.
      forgetViewer(queryClient);
    } catch (error) {
      toast.error("Could not sign out.", { description: errorMessage(error) });
      setPending(false);
    }
  }

  return { signOut, pending };
}
