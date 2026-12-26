import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NameForm } from "./name-form";

/**
 * Asks for a name, for something made or renamed from a place without room for a field, such as a
 * menu item, which opens it with `open`.
 */
export function NameDialog({
  open,
  onOpenChange,
  title,
  initialName = "",
  maxLength,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialName?: string;
  maxLength: number;
  submitLabel: string;
  /** Closes the dialog once done. Rejects when the name was not taken; the form shows why. */
  onSubmit: (name: string) => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <NameForm
          label="Name"
          initialName={initialName}
          maxLength={maxLength}
          submitLabel={submitLabel}
          onSubmit={async (name) => {
            await onSubmit(name);
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
