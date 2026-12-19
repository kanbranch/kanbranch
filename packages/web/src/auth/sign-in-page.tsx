import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { forgetViewer } from "@/api/queries";
import { AuthForm, type AuthMode } from "./auth-form";
import { AUTH_LINK_CLASS, AuthPage } from "./auth-page";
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
 * Sign-in or sign-up, then on to `redirect`: the page that sent the person here.
 */
export function SignInPage({ mode, redirect }: { mode: AuthMode; redirect: string | undefined }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const text = PAGE_TEXT[mode];

  async function signedIn(): Promise<void> {
    // Whatever is cached belonged to whoever used this tab before.
    forgetViewer(queryClient);
    if (mode === "sign-up") {
      toast("Welcome! We emailed you a link to confirm your address.");
    }
    await navigate({ href: safeRedirect(redirect) });
  }

  return (
    <AuthPage title={text.title}>
      <AuthForm key={mode} mode={mode} onSignedIn={signedIn} />
      {mode === "sign-in" && (
        <Link to="/forgot-password" className={`${AUTH_LINK_CLASS} self-start text-sm`}>
          Forgot your password?
        </Link>
      )}
      <p className="text-muted-foreground text-sm">
        {text.prompt}{" "}
        <Link to={text.other.to} search={{ redirect }} className={AUTH_LINK_CLASS}>
          {text.other.text}
        </Link>
      </p>
    </AuthPage>
  );
}
