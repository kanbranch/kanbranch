import { useQuery } from "@tanstack/react-query";
import { aboutQuery } from "@/api/queries";

/** Where people write to for help with this server, or undefined when its operator set none. */
export function useSupportEmail(): string | undefined {
  return useQuery(aboutQuery()).data?.supportEmail ?? undefined;
}

/** An address that opens the viewer's email program to write to it. */
export function EmailLink({ address }: { address: string }) {
  return (
    <a
      href={`mailto:${address}`}
      className="wrap-anywhere text-foreground underline underline-offset-4"
    >
      {address}
    </a>
  );
}
