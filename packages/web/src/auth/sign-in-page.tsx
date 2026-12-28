import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { aboutQuery, forgetViewer } from "@/api/queries";
import { AuthForm, type AuthMode } from "./auth-form";
import { AUTH_LINK_CLASS, AuthPage } from "./auth-page";
import { ProviderButton, providerErrorText } from "./provider-sign-in";
import { safeRedirect } from "./redirect";

const PAGE_TEXT = {
  "sign-in": {
    title: "Sign in to KanBranch",
    prompt: "New here?",
    other: { to: "/sign-up", text: "Create an account" },
  },
  "sign-up": {
    title: "Create your KanBranch account",
    prompt: "Already have an account?",
    other: { to: "/sign-in", text: "Sign in" },
  },
} as const;

/**
 * Sign-in or sign-up, by email and password or through the server's providers, then on to
 * `redirect`: the page that sent the person here. `error` is why a provider's sign-in failed, and
 * `email` the address an invitation was sent to and `invitation` its code. Servers that only take
 * invited people show the sign-up form with one, and otherwise say so.
 */
export function SignInPage({
  mode,
  redirect,
  email,
  invitation,
  error,
}: {
  mode: AuthMode;
  redirect: string | undefined;
  email?: string | undefined;
  invitation?: string | undefined;
  error?: string | undefined;
}) {
  const { data: about, isPending } = useQuery(aboutQuery());
  const providers = about?.signInProviders ?? [];
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const text = PAGE_TEXT[mode];
  const needsInvitation = about?.signUps === "invited" && invitation === undefined;
  const search = { redirect, email, invitation };

  async function signedIn(): Promise<void> {
    // Whatever is cached belonged to whoever used this tab before.
    forgetViewer(queryClient);
    if (mode === "sign-up") {
      // The first account may close sign-ups to anyone not invited.
      void queryClient.invalidateQueries({ queryKey: aboutQuery().queryKey });
      toast("Welcome! We emailed you a link to confirm your address.");
    }
    await navigate({ href: safeRedirect(redirect) });
  }

  return (
    <AuthPage title={text.title}>
      {error !== undefined && (
        <p role="alert" className="text-destructive text-sm">
          {providerErrorText(error)}
        </p>
      )}
      {mode === "sign-up" && needsInvitation && (
        <p className="text-sm">
          Only invited people can create an account here. If someone invited you, open the link in
          the email you got.
        </p>
      )}
      {(mode === "sign-in" || !(isPending || needsInvitation)) && (
        <AuthForm
          key={mode}
          mode={mode}
          email={email}
          invitation={invitation}
          onSignedIn={signedIn}
        />
      )}
      {mode === "sign-in" && (
        <Link to="/forgot-password" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
          Forgot your password?
        </Link>
      )}
      {providers.length > 0 && (
        <>
          <div className="flex items-center gap-3 text-muted-foreground text-xs before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            or
          </div>
          {providers.map((provider) => (
            <ProviderButton key={provider.id} provider={provider} redirect={redirect} />
          ))}
        </>
      )}
      {!(mode === "sign-in" && needsInvitation) && (
        <p className="text-muted-foreground text-sm">
          {text.prompt}{" "}
          <Link to={text.other.to} search={search} className={AUTH_LINK_CLASS}>
            {text.other.text}
          </Link>
        </p>
      )}
    </AuthPage>
  );
}
