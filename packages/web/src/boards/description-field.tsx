import { type MouseEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type CardNumberRenderer, Markdown } from "@/components/markdown";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { choiceOf } from "@/lib/choice";
import { cn } from "@/lib/utils";
import { MAX_DESCRIPTION_LENGTH } from "./card-edits";

const DESCRIPTION_VIEWS = ["write", "preview"] as const;

/** As tall as the text, up to a limit, or all the room a window made taller gives it. */
const BOX_HEIGHT = "max-h-60 min-h-24 flex-1 in-data-[resized~=height]:max-h-none";

const TAB =
  "h-6 flex-none rounded-md px-2 text-xs group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-active dark:data-active:border-transparent dark:data-active:bg-active";

/**
 * A description in Markdown, such as a card's: written in a field, or previewed formatted. It
 * opens on the preview when there is something to show, and a click there goes back to writing,
 * unless it selected text or pressed a link.
 *
 * @param id The field's id, unique on the page.
 * @param cardNumber Shows the card numbers in the preview, such as `#12`.
 * @param writeFirst Opens on writing, with the field focused, as after pressing an Edit button.
 */
export function DescriptionField({
  id,
  value,
  onChange,
  cardNumber,
  writeFirst = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  cardNumber?: CardNumberRenderer | undefined;
  writeFirst?: boolean;
}) {
  const [view, setView] = useState<(typeof DESCRIPTION_VIEWS)[number]>(
    writeFirst || value === "" ? "write" : "preview",
  );
  const field = useRef<HTMLTextAreaElement>(null);
  const focusFirst = useRef(writeFirst);

  useEffect(() => {
    if (focusFirst.current) {
      focusFirst.current = false;
      field.current?.focus();
    }
  }, []);

  function write(): void {
    flushSync(() => setView("write"));
    field.current?.focus();
  }

  function writeOnClick(event: MouseEvent<HTMLElement>): void {
    const onControl = event.target instanceof Element && event.target.closest("a, input") !== null;
    const selection = window.getSelection();
    const selected =
      selection !== null &&
      !selection.isCollapsed &&
      event.currentTarget.contains(selection.anchorNode);
    if (!onControl && !selected) {
      write();
    }
  }

  return (
    <Tabs
      value={view}
      onValueChange={(next) => setView(choiceOf(String(next), DESCRIPTION_VIEWS))}
      className="flex-1 gap-1.5"
    >
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={view === "write" ? id : undefined}>Description</Label>
        <TabsList aria-label="Description" className="h-auto gap-0.5 bg-transparent p-0">
          <TabsTrigger value="write" className={TAB}>
            Write
          </TabsTrigger>
          <TabsTrigger value="preview" className={TAB}>
            Preview
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="write" className="flex flex-col">
        <Textarea
          ref={field}
          id={id}
          rows={4}
          maxLength={MAX_DESCRIPTION_LENGTH}
          placeholder="Markdown works here: **bold**, lists, links..."
          // Solid, so the page behind the window's glass doesn't show through the text.
          className={cn(BOX_HEIGHT, "bg-card dark:bg-card")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </TabsContent>
      <TabsContent
        value="preview"
        className={cn(
          BOX_HEIGHT,
          "cursor-text overflow-y-auto rounded-lg border border-input bg-card px-2.5 py-2",
        )}
        onClick={writeOnClick}
      >
        {value.trim() === "" ? (
          <p className="text-muted-foreground">Nothing to preview.</p>
        ) : (
          <Markdown text={value} cardNumber={cardNumber} />
        )}
      </TabsContent>
    </Tabs>
  );
}
