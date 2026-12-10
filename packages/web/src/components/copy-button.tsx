import { CheckIcon } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** How long the button says it copied. */
const COPIED_MS = 2000;

/**
 * A button that copies `text` and says so in place for a moment, and to screen readers. Not
 * with a toast: those sit over the buttons at the foot of dialogs, where copying happens.
 *
 * @param what What `text` is, for its label and messages: "Copy the {what}".
 */
export function CopyButton({
  text,
  what,
  ...props
}: { text: string; what: string } & Omit<ComponentProps<typeof Button>, "onClick" | "children">) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.error(`Could not copy the ${what}. Select it and copy it yourself.`);
    }
  }

  return (
    <>
      <Button {...props} aria-label={`Copy the ${what}`} onClick={() => void copy()}>
        {copied ? (
          <>
            <CheckIcon data-icon="inline-start" aria-hidden />
            Copied
          </>
        ) : (
          "Copy"
        )}
      </Button>
      <span role="status" className="sr-only">
        {copied ? `Copied the ${what}.` : ""}
      </span>
    </>
  );
}
