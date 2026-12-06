import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A token the API just made, whose secret it never shows again. */
export interface IssuedToken {
  readonly agentName: string;
  readonly secret: string;
}

/**
 * Shows a new token's secret with a way to copy it. It only closes through Done, so the
 * secret can't vanish by a stray click before it was saved.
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
  async function copy(secret: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success("Copied the token.");
    } catch {
      toast.error("Could not copy the token. Select it and copy it yourself.");
    }
  }

  return (
    <AlertDialog open={open && issued !== undefined}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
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
          <Button
            variant="outline"
            onClick={() => {
              if (issued !== undefined) {
                void copy(issued.secret);
              }
            }}
          >
            Copy
          </Button>
        </div>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>Done</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
