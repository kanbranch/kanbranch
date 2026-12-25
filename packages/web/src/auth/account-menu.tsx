import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, LogOutIcon, SettingsIcon } from "lucide-react";
import { sessionQuery } from "@/api/queries";
import { NameInitial } from "@/components/name-initial";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAppWindows } from "@/layout/app-windows";
import { SidebarItem } from "@/layout/sidebar-item";
import { useSignOut } from "./use-sign-out";

const RAIL_COLUMN = "flex flex-col gap-0.5 group-data-collapsed/sidebar:gap-2";

/**
 * Who is signed in, for the foot of the sidebar. Clicking them slides a menu open right below,
 * with their settings and signing out.
 */
export function AccountMenu() {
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
        <SettingsItem />
        <SignOutItem />
      </CollapsibleContent>
    </Collapsible>
  );
}

function SettingsItem() {
  const windows = useAppWindows();
  const open = windows.open === "settings";

  return (
    <SidebarItem
      icon={<SettingsIcon aria-hidden />}
      label="Settings"
      active={open}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => windows.show("settings")}
    />
  );
}

function SignOutItem() {
  const { signOut, pending } = useSignOut();

  return (
    <SidebarItem
      icon={<LogOutIcon aria-hidden />}
      label="Sign out"
      disabled={pending}
      onClick={() => void signOut()}
    />
  );
}
