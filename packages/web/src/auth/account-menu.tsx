import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon, LogOutIcon, SettingsIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { sessionQuery } from "@/api/queries";
import { NameInitial } from "@/components/name-initial";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SidebarItem } from "@/layout/sidebar-item";
import { useSidebar } from "@/layout/sidebar-state";
import { authClient, unwrapAuth } from "./auth-client";

const RAIL_COLUMN =
  "flex flex-col gap-0.5 group-data-collapsed/sidebar:items-center group-data-collapsed/sidebar:gap-2";

/**
 * Who is signed in, for the foot of the sidebar. Clicking them slides a menu open right below,
 * with their settings and signing out.
 */
export function AccountMenu({
  settingsOpen,
  onOpenSettings,
}: {
  settingsOpen: boolean;
  onOpenSettings: () => void;
}) {
  const session = useQuery(sessionQuery());

  if (!session.data) {
    return null;
  }
  const { name } = session.data.user;
  return (
    <Collapsible className={`mt-2 ${RAIL_COLUMN}`}>
      <CollapsibleTrigger
        render={
          <SidebarItem
            icon={
              <NameInitial
                name={name}
                className="rounded-full bg-primary text-primary-foreground"
              />
            }
            label={name}
            className="group/account h-9 pl-1.5 group-data-collapsed/sidebar:h-8 group-data-collapsed/sidebar:pl-0"
          >
            <ChevronDownIcon
              aria-hidden
              className="text-muted-foreground transition-transform duration-100 group-aria-expanded/account:rotate-180 motion-reduce:transition-none"
            />
          </SidebarItem>
        }
      />
      <CollapsibleContent
        className={`h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-100 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none ${RAIL_COLUMN}`}
      >
        <SettingsItem open={settingsOpen} onOpen={onOpenSettings} />
        <SignOutItem />
      </CollapsibleContent>
    </Collapsible>
  );
}

function SettingsItem({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const { closeOverlay } = useSidebar();

  return (
    <SidebarItem
      icon={<SettingsIcon aria-hidden />}
      label="Settings"
      active={open}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => {
        // Over the page, the sidebar would cover the window.
        closeOverlay();
        onOpen();
      }}
    />
  );
}

function SignOutItem() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function signOut(): Promise<void> {
    setPending(true);
    try {
      await unwrapAuth(authClient.signOut());
      queryClient.setQueryData(sessionQuery().queryKey, null);
      await navigate({ to: "/sign-in", search: { redirect: undefined } });
      // Only once no page shows what is cached, or it would be fetched again without a session.
      queryClient.clear();
    } catch (error) {
      toast.error("Could not sign out.", { description: errorMessage(error) });
      setPending(false);
    }
  }

  return (
    <SidebarItem
      icon={<LogOutIcon aria-hidden />}
      label="Sign out"
      disabled={pending}
      onClick={() => void signOut()}
    />
  );
}
