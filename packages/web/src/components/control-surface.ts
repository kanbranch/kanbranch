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

/** A frame around a few options in a bar, one of them chosen, such as a board's views. */
export const SWITCH_FRAME = "flex h-7 items-stretch rounded-[8px] border bg-(--ws-switch-fill)";

/** An option in a `SWITCH_FRAME`, filled while it is the current page or pressed. */
export const SWITCH_OPTION =
  "flex items-center gap-1.5 rounded-[7px] px-2.5 font-semibold text-[13px] text-muted-foreground outline-none ring-ring hover:text-foreground focus-visible:ring-2 aria-[current=page]:bg-active aria-[current=page]:text-foreground aria-pressed:bg-active aria-pressed:text-foreground [&>svg]:size-3.5";
