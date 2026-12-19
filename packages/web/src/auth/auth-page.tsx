import type { ReactNode } from "react";
import { SourceLinks } from "@/components/source-links";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** A page for people who aren't signed in: a card in the middle, titled, over the source links. */
export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>{title}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">{children}</CardContent>
      </Card>
      <footer className="text-sm">
        <SourceLinks />
      </footer>
    </main>
  );
}

/** Classes of a link in an `AuthPage`'s text. */
export const AUTH_LINK_CLASS = "text-foreground underline underline-offset-4";
