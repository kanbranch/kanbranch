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

interface Question {
  title: string;
  description: string;
  /** The confirming action's text, e.g. "Delete". */
  confirmLabel: string;
  onConfirm: () => void;
}

/** A small button for something destructive, which asks first. */
export function ConfirmButton({
  label,
  confirmLabel = label,
  ariaLabel,
  variant = "ghost",
  className,
  title,
  description,
  pending,
  onConfirm,
}: Omit<Question, "confirmLabel"> & {
  /** Text of the button, and of the dialog's confirming action unless `confirmLabel` is given. */
  label: string;
  confirmLabel?: string;
  /** For buttons whose label alone doesn't say what they act on, e.g. in a list. */
  ariaLabel?: string | undefined;
  /** Quiet by default, for lists; `destructive` where deleting is the point, e.g. in settings. */
  variant?: "ghost" | "destructive";
  className?: string;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            variant={variant}
            size="sm"
            disabled={pending}
            aria-label={ariaLabel}
            className={className}
          />
        }
      >
        {label}
      </AlertDialogTrigger>
      <QuestionContent
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        onConfirm={() => {
          setOpen(false);
          onConfirm();
        }}
      />
    </AlertDialog>
  );
}

/**
 * The same question as `ConfirmButton`'s, asked by something else, such as a menu item, which
 * opens it with `open`.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  ...question
}: Question & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <QuestionContent
        {...question}
        onConfirm={() => {
          onOpenChange(false);
          onConfirm();
        }}
      />
    </AlertDialog>
  );
}

function QuestionContent({ title, description, confirmLabel, onConfirm }: Question) {
  return (
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction variant="destructive" onClick={onConfirm}>
          {confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
