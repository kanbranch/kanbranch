import { KeyRoundIcon } from "lucide-react";
import { useId } from "react";
import type { WindowTokens } from "@/components/content-area";
import { CopyButton } from "@/components/copy-button";
import { FloatingWindow } from "@/components/floating-window";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agentTokenWindowOf, useAppWindows, useShownWindow } from "@/layout/app-windows";
import { type McpConnection, mcpConnection } from "./mcp-connection";

/** Wide enough for the command to connect an agent in a few lines. */
const WINDOW_TOKENS: WindowTokens = { "--win-width": "560px" };

/** A token the API just made, whose secret it never shows again. */
export interface IssuedToken {
  readonly agentName: string;
  readonly secret: string;
}

/**
 * Shows a new token's secret with a way to copy it, and how to connect an agent with it. Closing
 * it goes back to the workspace's agents, and Done says the secret was saved; a press outside
 * doesn't close it, so the secret can't vanish by a stray click.
 */
export function AgentTokenWindow() {
  const windows = useAppWindows();
  const open = agentTokenWindowOf(windows.open);
  const shown = useShownWindow(open);
  if (shown === undefined) {
    return null;
  }
  const connection = mcpConnection(window.location.origin, shown.secret);
  const backToAgents = () =>
    windows.show({ kind: "workspace", workspaceId: shown.workspaceId, panel: "agents" });

  return (
    <FloatingWindow
      title={`Token for ${shown.agentName}`}
      icon={<KeyRoundIcon aria-hidden />}
      tokens={WINDOW_TOKENS}
      open={open !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          backToAgents();
        }
      }}
      footer={<Button onClick={backToAgents}>Done</Button>}
    >
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground">
          Copy it now: it won't be shown again. The agent sends it in every request as{" "}
          <code className="font-mono text-xs">Authorization: Bearer &lt;token&gt;</code>.
        </p>
        <div className="flex gap-2">
          <Input
            readOnly
            aria-label="Token"
            className="font-mono text-xs"
            value={shown.secret}
            onFocus={(event) => event.target.select()}
          />
          <CopyButton variant="outline" text={shown.secret} what="token" />
        </div>
        <ConnectAgent connection={connection} />
      </div>
    </FloatingWindow>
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
