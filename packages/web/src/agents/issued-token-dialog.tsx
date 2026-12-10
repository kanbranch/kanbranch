import { useId } from "react";
import { CopyButton } from "@/components/copy-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { type McpConnection, mcpConnection } from "./mcp-connection";

/** A token the API just made, whose secret it never shows again. */
export interface IssuedToken {
  readonly agentName: string;
  readonly secret: string;
}

/**
 * Shows a new token's secret with a way to copy it, and how to connect an agent with it. It
 * only closes through Done, so the secret can't vanish by a stray click before it was saved.
 */
export function IssuedTokenDialog({
  issued,
  open,
  onClose,
}: {
  /** Kept while the dialog closes, so its text doesn't blank out mid-animation. */
  issued: IssuedToken | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const connection =
    issued === undefined ? undefined : mcpConnection(window.location.origin, issued.secret);

  return (
    <AlertDialog open={open && issued !== undefined}>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Token for {issued?.agentName}</AlertDialogTitle>
          <AlertDialogDescription>
            Copy it now: it won't be shown again. The agent sends it in every request as{" "}
            <code className="font-mono text-xs">Authorization: Bearer &lt;token&gt;</code>.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex gap-2">
          <Input
            readOnly
            aria-label="Token"
            className="font-mono text-xs"
            value={issued?.secret ?? ""}
            onFocus={(event) => event.target.select()}
          />
          <CopyButton variant="outline" text={issued?.secret ?? ""} what="token" />
        </div>
        {connection !== undefined && <ConnectAgent connection={connection} />}
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>Done</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The MCP server's address, and ways to add it to an agent with the token filled in. */
function ConnectAgent({ connection }: { connection: McpConnection }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="font-medium text-sm">
          Connect the agent
        </h3>
        <p className="text-muted-foreground text-sm">
          It reaches KanBranch's MCP server at{" "}
          <code className="font-mono text-xs wrap-anywhere">{connection.url}</code>, sending the
          token. Both of these have it filled in.
        </p>
      </div>
      <Snippet label="Claude Code" what="command" text={connection.claudeCommand} />
      <Snippet label="JSON configuration" what="configuration" text={connection.jsonConfig} />
    </section>
  );
}

function Snippet({ label, what, text }: { label: string; what: string; text: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm">{label}</span>
        <CopyButton variant="ghost" size="sm" text={text} what={what} />
      </div>
      <pre className="whitespace-pre-wrap rounded-md bg-muted p-2 font-mono text-xs wrap-anywhere">
        {text}
      </pre>
    </div>
  );
}
