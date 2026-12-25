import { RotateCcwIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

/**
 * A setting's name and what it does, beside its control. A control that takes `id` is labelled by
 * the row, and can refer to its text by `id` with `-label` and `-detail` after it; one that names
 * itself, such as a button, goes without. A setting that isn't at its default has an `onReset`,
 * offered by a button beside its name, where showing it moves nothing else.
 */
export function SettingRow({
  id,
  label,
  detail,
  onReset,
  children,
}: {
  id?: string | undefined;
  label: string;
  detail?: string | undefined;
  onReset?: (() => void) | undefined;
  children: ReactNode;
}) {
  const controlRef = useRef<HTMLDivElement>(null);

  function reset(): void {
    onReset?.();
    // The button goes away, and would take the focus with it.
    controlRef.current
      ?.querySelector<HTMLElement>("button, input, [role=switch], [role=radio]")
      ?.focus();
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          {id === undefined ? (
            <p className="font-semibold">{label}</p>
          ) : (
            <Label id={`${id}-label`} htmlFor={id} className="font-semibold">
              {label}
            </Label>
          )}
          {onReset && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Reset ${label}`}
              title="Reset to default"
              className="-my-1.5 text-muted-foreground"
              onClick={reset}
            >
              <RotateCcwIcon aria-hidden />
            </Button>
          )}
        </div>
        {detail !== undefined && (
          <p id={id && `${id}-detail`} className="text-muted-foreground">
            {detail}
          </p>
        )}
      </div>
      <div ref={controlRef}>{children}</div>
    </div>
  );
}
