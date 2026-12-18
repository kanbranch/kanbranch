import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { forgetViewer } from "@/api/queries";
import { SourceLinks } from "@/components/source-links";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthForm, type AuthMode } from "./auth-form";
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
    await navigate({ href: safeRedirect(redirect) });
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>{text.title}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <AuthForm key={mode} mode={mode} onSignedIn={signedIn} />
          <p className="text-muted-foreground text-sm">
            {text.prompt}{" "}
            <Link
              to={text.other.to}
              search={{ redirect }}
              className="text-foreground underline underline-offset-4"
            >
              {text.other.text}
            </Link>
          </p>
        </CardContent>
      </Card>
      <footer className="text-sm">
        <SourceLinks />
      </footer>
    </main>
  );
}
