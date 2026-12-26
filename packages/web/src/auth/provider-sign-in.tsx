import type { SignInProvider } from "@kanbranch/api-client";
import { useState } from "react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { AuthError, authClient, unwrapAuth } from "./auth-client";
import { safeRedirect } from "./redirect";

/**
 * A button that signs in, or up, through a provider: it leaves for the provider's page, which
 * leads back to `redirect`, or to the sign-in page with an `error`.
 */
export function ProviderButton({
  provider,
  redirect,
}: {
  provider: SignInProvider;
  redirect: string | undefined;
}) {
  const [error, setError] = useState<string | undefined>(undefined);
  const [leaving, setLeaving] = useState(false);

  async function leave(): Promise<void> {
    setLeaving(true);
    setError(undefined);
    try {
      await unwrapAuth(
        authClient.signIn.social({
          provider: provider.id,
          callbackURL: `${window.location.origin}${safeRedirect(redirect)}`,
          errorCallbackURL: signInPageUrl(redirect),
        }),
      );
    } catch (caught) {
      setError(
        caught instanceof AuthError && caught.code === "PROVIDER_NOT_FOUND"
          ? `KanBranch can't reach ${provider.name} right now. Try again in a while.`
          : errorMessage(caught),
      );
    }
    // Also once leaving, as the browser may show this page again on going back.
    setLeaving(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" disabled={leaving} onClick={() => void leave()}>
        Continue with {provider.name}
      </Button>
      {error !== undefined && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

function signInPageUrl(redirect: string | undefined): string {
  const url = new URL("/sign-in", window.location.origin);
  if (redirect !== undefined) {
    url.searchParams.set("redirect", redirect);
  }
  return url.href;
}

/**
 * Why a sign-in through a provider failed, from the `error` it came back with. The address may
 * hold any text, so none of it is shown.
 */
export function providerErrorText(error: string): string {
  switch (error) {
    case "access_denied":
      return "The sign-in was canceled, or you aren't allowed in.";
    case "account_not_linked":
      return "An account with your email exists already. Sign in with its password and confirm the email in Settings, then try again. If it is confirmed, the provider hasn't confirmed yours.";
    case "email_not_found":
      return "KanBranch needs your email, which it wasn't given.";
    case "state_mismatch":
    case "state_not_found":
    case "state_invalid":
      return "The sign-in took too long or began in another browser. Try again.";
    default:
      return "The sign-in didn't work. Try again, and tell whoever runs this server if it keeps failing.";
  }
}
