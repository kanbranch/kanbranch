import { problemTypeOf } from "@kanbranch/core";
import { Markdown } from "@/components/markdown";
import { SourceLinks } from "@/components/source-links";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * The page a problem's `type` leads to, which says what the problem means and what to do about
 * it, for whoever reads an API answer, above links to the API's reference among others. Anyone
 * may open it, signed in or not.
 *
 * @param slug The last part of the problem's `type`, such as `card-locked`.
 */
export function ProblemTypePage({ slug }: { slug: string }) {
  const problem = problemTypeOf(slug);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>
            <h1>{problem?.title ?? "Unknown problem type"}</h1>
          </CardTitle>
          {problem && (
            <CardDescription>
              Status {problem.status}, type <code>{problem.type}</code>
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          {problem ? (
            <Markdown text={problem.description} />
          ) : (
            <p>
              KanBranch answers with no problem of type{" "}
              <code className="wrap-anywhere">/problems/{slug}</code>.
            </p>
          )}
        </CardContent>
      </Card>
      <footer className="text-sm">
        <SourceLinks />
      </footer>
    </main>
  );
}
