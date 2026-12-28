import type { WorkspaceRole } from "@kanbranch/api-client";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { choiceOf } from "@/lib/choice";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "./member-rows";

const PILL = "h-[22px] rounded-[11px] px-2.5 font-medium text-xs";

/**
 * Someone's role in a pill, at the end of a member's or an agent's row. When the viewer may
 * change the role, or has `actions` for them, such as removing them, the pill opens a menu of both.
 */
export function RoleMenu<Role extends WorkspaceRole>({
  role,
  roleChoices,
  name,
  disabled = false,
  onRoleChange,
  actions,
}: {
  role: WorkspaceRole;
  /** Roles the viewer may switch to; empty when they may not. */
  roleChoices: readonly Role[];
  /** Whose role it is, for screen readers. */
  name: string;
  disabled?: boolean;
  onRoleChange: (role: Role) => void;
  /** Menu items after the roles, e.g. a `DropdownMenuItem` that removes them. */
  actions?: ReactNode;
}) {
  if (roleChoices.length === 0 && actions === undefined) {
    return (
      <Badge variant="outline" className={PILL}>
        {ROLE_LABELS[role]}
      </Badge>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            variant="outline"
            aria-label={`Role of ${name}: ${ROLE_LABELS[role]}`}
            className={cn(PILL, "gap-1 pr-1.5 [&_svg:not([class*='size-'])]:size-3")}
          />
        }
      >
        {ROLE_LABELS[role]}
        <ChevronDownIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-40">
        {roleChoices.length > 0 && (
          <DropdownMenuRadioGroup
            value={role}
            onValueChange={(value) => onRoleChange(choiceOf(String(value), roleChoices))}
          >
            {roleChoices.map((choice) => (
              <DropdownMenuRadioItem key={choice} value={choice} closeOnClick>
                {ROLE_LABELS[choice]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        )}
        {roleChoices.length > 0 && actions !== undefined && <DropdownMenuSeparator />}
        {actions}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
