import { errorMessage } from "@/api/client";

/** Explains why something could not load. */
export function ErrorMessage({ title, error }: { title: string; error: unknown }) {
  return (
    <div role="alert" className="flex flex-col gap-1 p-6">
      <p className="font-medium">{title}</p>
      <p className="text-muted-foreground text-sm">{errorMessage(error)}</p>
    </div>
  );
}
