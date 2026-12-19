import { type ReactNode, useId, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Question {
  title: string;
  description: string;
  /** The confirming action's text, e.g. "Delete". */
  confirmLabel: string;
  /** More of the question between its text and its buttons, such as a choice the action takes. */
  details?: ReactNode;
  /**
   * What must be typed before the action is offered, such as a workspace's name, for deletes
   * that take a lot with them. Without it, a press of the action is enough.
   */
  typeToConfirm?: string | undefined;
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
  details,
  typeToConfirm,
  pending,
  onConfirm,
}: Omit<Question, "confirmLabel"> & {
  /** Text of the button, and of the dialog's confirming action unless `confirmLabel` is given. */
  label: string;
  confirmLabel?: string;
  /** For buttons whose label alone doesn't say what they act on, e.g. in a list. */
  ariaLabel?: string | undefined;
  /**
   * Quiet by default, for lists; `outline` beside other settings' buttons; `destructive` where
   * deleting is the point, e.g. in settings.
   */
  variant?: "ghost" | "outline" | "destructive";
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
        details={details}
        typeToConfirm={typeToConfirm}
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
 * opens it with `open`. Confirming calls `onConfirm`, then `onOpenChange(false)`, so a close
 * that follows no confirmation is a refusal.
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
          onConfirm();
          onOpenChange(false);
        }}
      />
    </AlertDialog>
  );
}

function QuestionContent(question: Question) {
  return (
    <AlertDialogContent>
      {/* Inside the popup, so what was typed is gone when it opens again. */}
      <QuestionForm {...question} />
    </AlertDialogContent>
  );
}

function QuestionForm({
  title,
  description,
  confirmLabel,
  details,
  typeToConfirm,
  onConfirm,
}: Question) {
  const fieldId = useId();
  const [typed, setTyped] = useState("");
  const confirmed = typeToConfirm === undefined || typed.trim() === typeToConfirm;

  return (
    // `contents`, so its parts stay laid out by the popup.
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) {
          onConfirm();
        }
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      {details}
      {typeToConfirm !== undefined && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={fieldId} className="block font-normal leading-normal select-text">
            Type <strong className="wrap-anywhere font-semibold">{typeToConfirm}</strong> to
            confirm.
          </Label>
          <Input
            id={fieldId}
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction type="submit" variant="destructive" disabled={!confirmed}>
          {confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </form>
  );
}
