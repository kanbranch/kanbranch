import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEscapeKey } from "./use-escape-key";

/** The X at the top left of a page that is done once closed. Escape closes the page too. */
export function ClosePageButton({
  label,
  disabled = false,
  onClose,
}: {
  /** What closing does, e.g. "Back to boards". */
  label: string;
  /** Keeps the page open, Escape included, e.g. while it saves. */
  disabled?: boolean;
  onClose: () => void;
}) {
  useEscapeKey(() => {
    if (!disabled) {
      onClose();
    }
  });

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={`${label} (Esc)`}
      disabled={disabled}
      onClick={onClose}
    >
      <XIcon aria-hidden />
    </Button>
  );
}
