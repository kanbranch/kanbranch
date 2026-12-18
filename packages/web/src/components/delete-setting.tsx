import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmButton } from "./confirm-button";
import { SettingRow } from "./setting-row";

/** Deletes something for good, such as a board, from its settings, after asking. */
export function DeleteSetting({
  kind,
  name,
  detail,
  warning,
  askForName = false,
  pending,
  onDelete,
}: {
  /** What it is, e.g. "board". */
  kind: string;
  name: string;
  /** What deleting it does, beside the button. */
  detail: string;
  /** What the question says goes with it. */
  warning: string;
  /** Whether the question also asks for the name to be typed, for what takes a lot with it. */
  askForName?: boolean;
  pending: boolean;
  onDelete: () => Promise<unknown>;
}) {
  async function remove(): Promise<void> {
    try {
      await onDelete();
      toast.success(`Deleted ${name}.`);
    } catch (error) {
      toast.error(`Could not delete ${name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <SettingRow label={`Delete ${kind}`} detail={detail}>
      <ConfirmButton
        variant="destructive"
        label="Delete…"
        ariaLabel={`Delete ${kind}`}
        confirmLabel={`Delete ${kind}`}
        className="h-8 border-destructive/50 bg-transparent px-3 dark:bg-transparent"
        title={`Delete ${name}?`}
        description={`${warning} This can't be undone.`}
        typeToConfirm={askForName ? name : undefined}
        pending={pending}
        onConfirm={() => void remove()}
      />
    </SettingRow>
  );
}
