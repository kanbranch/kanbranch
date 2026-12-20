/** The look of controls that aren't buttons, such as a search field, matching outlined buttons. */
export const CONTROL_SURFACE =
  "h-[30px] rounded-md border border-border bg-background dark:border-input dark:bg-input/30";

/** A field holding an input and what goes around it, such as a search field's icon and buttons. */
export const FIELD_SURFACE = `${CONTROL_SURFACE} flex min-w-0 items-center gap-1.5 pr-1 pl-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50`;

/**
 * The input of a field that a button turns into, such as a search field: it grows from nothing
 * to its width as it shows, quickly. Give it that width.
 */
export const GROWING_INPUT =
  "min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground transition-[width] duration-150 ease-out starting:w-0 motion-reduce:transition-none";
