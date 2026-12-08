import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** A small button for something destructive, which asks first. */
export function ConfirmButton({
  label,
  ariaLabel,
  variant = "ghost",
  title,
  description,
  pending,
  onConfirm,
}: {
  /** Text of the button and of the dialog's confirming action. */
  label: string;
  /** For buttons whose label alone doesn't say what they act on, e.g. in a list. */
  ariaLabel?: string | undefined;
  /** Quiet by default, for lists; `destructive` where deleting is the point, e.g. in settings. */
  variant?: "ghost" | "destructive";
  title: string;
  description: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant={variant} size="sm" disabled={pending} aria-label={ariaLabel} />}
      >
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
