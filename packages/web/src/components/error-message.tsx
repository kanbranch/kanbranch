/** Explains why something could not load. */
export function ErrorMessage({ title, error }: { title: string; error: Error }) {
  return (
    <div role="alert" className="flex flex-col gap-1 p-6">
      <p className="font-medium">{title}</p>
      <p className="text-muted-foreground text-sm">{error.message}</p>
    </div>
  );
}
