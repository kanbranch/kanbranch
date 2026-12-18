import { useQuery } from "@tanstack/react-query";
import { aboutQuery } from "@/api/queries";

/** Written beside the app by its build, so the dev server has none. */
const NOTICES_PATH = "/third-party-notices.txt";

/**
 * Links to this server's source code, when its operator set where it is, and to the licenses of
 * the packages in the app. The AGPL asks for the first wherever people use a changed version.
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
    </ul>
  );
}

function NewTabLink({ href, children }: { href: string; children: string }) {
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
