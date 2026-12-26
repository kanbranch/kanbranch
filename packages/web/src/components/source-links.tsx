import { useQuery } from "@tanstack/react-query";
import { aboutQuery } from "@/api/queries";

/** Written beside the app by its build, so the dev server has none. */
const NOTICES_PATH = "/third-party-notices.txt";
/** The API's reference, a page of its own beside the app's (`api-docs.html`). */
export const API_DOCS_PATH = "/api-docs";

/**
 * Links to this server's source code, when its operator set where it is, to the licenses of the
 * packages in the app, and to its API's reference. The AGPL asks for the first wherever people
 * use a changed version.
 */
export function SourceLinks() {
  const about = useQuery(aboutQuery());
  const sourceUrl = about.data?.sourceUrl;

  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {sourceUrl && (
        <li>
          <NewTabLink href={sourceUrl}>Source code</NewTabLink>
        </li>
      )}
      <li>
        <NewTabLink href={NOTICES_PATH}>Third-party licenses</NewTabLink>
      </li>
      <li>
        <NewTabLink href={API_DOCS_PATH}>API reference</NewTabLink>
      </li>
    </ul>
  );
}

/** A link to a page outside the app, in a new tab. */
export function NewTabLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-foreground underline underline-offset-4"
    >
      {children}
    </a>
  );
}
