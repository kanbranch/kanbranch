import { cn } from "@/lib/utils";

/** The first letter of a name in a small tile, standing in for a picture beside the name. */
export function NameInitial({ name, className }: { name: string; className?: string }) {
  const [initial] = name.trim();
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-md font-medium text-xs uppercase",
        className,
      )}
    >
      {initial}
    </span>
  );
}
