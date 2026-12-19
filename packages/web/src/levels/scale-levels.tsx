import type { CardScale, Level, LevelColor, Scale } from "@kanbranch/api-client";
import { LEVEL_COLORS } from "@kanbranch/core";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { SCALE_NAMES } from "@/boards/card-levels";
import { ColorDot, LEVEL_COLOR_NAMES } from "@/boards/level-colors";
import { SCALE_ICONS } from "@/boards/level-icons";
import { ConfirmButton } from "@/components/confirm-button";
import { IconButton } from "@/components/icon-button";
import { InlineRename } from "@/components/inline-rename";
import { NameForm } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { choiceOf } from "@/lib/choice";
import { defaultReplacement, type LevelPlacement, neighborPlacement } from "./level-moves";
import { useAddLevel, useDeleteLevel, useMoveLevel, useUpdateLevel } from "./use-level-edits";

/** The longest level name the API takes. */
const MAX_LEVEL_NAME_LENGTH = 40;

/**
 * A scale's levels, lowest first, under its name: a workspace's or a board's own. With
 * `canChange`, they are added, renamed in place, moved and deleted, which asks which level the
 * cards rated with it move to.
 */
export function ScaleLevels({
  workspaceId,
  scale,
  canChange,
  detail,
  action,
}: {
  workspaceId: string;
  scale: Scale;
  canChange: boolean;
  /** A line about the levels below the scale's name. */
  detail?: string;
  /** A control beside the scale's name, such as one that changes which levels a board uses. */
  action?: ReactNode;
}) {
  const headingId = useId();
  const addLevel = useAddLevel(workspaceId);
  const scaleName = SCALE_NAMES[scale.kind];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <ScaleHeading id={headingId} kind={scale.kind} action={action} />
      {detail !== undefined && <p className="text-muted-foreground">{detail}</p>}
      {scale.levels.length === 0 ? (
        <p className="text-muted-foreground">
          No levels: cards aren't rated on {scaleName.toLowerCase()}.
        </p>
      ) : (
        <ol aria-labelledby={headingId} className="flex flex-col">
          {scale.levels.map((level) => (
            <LevelRow
              key={level.id}
              workspaceId={workspaceId}
              levels={scale.levels}
              level={level}
              canChange={canChange}
              scope={scale.boardId === null ? "this workspace's boards" : "this board"}
            />
          ))}
        </ol>
      )}
      {canChange && (
        <NameForm
          label={`New ${scaleName.toLowerCase()} level`}
          hideLabel
          placeholder="New level"
          maxLength={MAX_LEVEL_NAME_LENGTH}
          submitLabel="Add"
          pendingLabel="Adding..."
          onSubmit={(name) => addLevel.mutateAsync({ scaleId: scale.id, name })}
        />
      )}
    </section>
  );
}

/** A scale's icon and name, as a heading, with `action` at the end of its row. */
export function ScaleHeading({
  id,
  kind,
  action,
}: {
  id: string;
  kind: CardScale;
  action?: ReactNode;
}) {
  const Icon = SCALE_ICONS[kind];
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
      <h3 id={id} className="flex items-center gap-2 font-medium">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
        {SCALE_NAMES[kind]}
      </h3>
      {action}
    </div>
  );
}

function LevelRow({
  workspaceId,
  levels,
  level,
  canChange,
  scope,
}: {
  workspaceId: string;
  /** Every level of its scale, lowest first. */
  levels: readonly Level[];
  level: Level;
  canChange: boolean;
  /** Where cards are rated with it, e.g. "this board". */
  scope: string;
}) {
  const updateLevel = useUpdateLevel(workspaceId);
  const moveLevel = useMoveLevel(workspaceId);
  const up = neighborPlacement(levels, level.id, "up");
  const down = neighborPlacement(levels, level.id, "down");

  async function move(placement: LevelPlacement | undefined): Promise<void> {
    if (placement === undefined) {
      return;
    }
    try {
      await moveLevel.mutateAsync(placement);
    } catch (error) {
      toast.error(`Could not move ${level.name}.`, { description: errorMessage(error) });
    }
  }

  if (!canChange) {
    return (
      <li className="flex items-center gap-2 py-1.5">
        <ColorDot color={level.color} />
        {level.name}
      </li>
    );
  }
  return (
    <li className="flex min-h-10 items-center gap-1">
      <LevelColorMenu workspaceId={workspaceId} level={level} />
      <InlineRename
        name={level.name}
        label={`level ${level.name}`}
        className="min-w-0 flex-1"
        onRename={(name) => updateLevel.mutateAsync({ levelId: level.id, name })}
      />
      <IconButton
        label={`Move ${level.name} up`}
        variant="ghost"
        disabled={up === undefined || moveLevel.isPending}
        onClick={() => void move(up)}
      >
        <ArrowUpIcon aria-hidden />
      </IconButton>
      <IconButton
        label={`Move ${level.name} down`}
        variant="ghost"
        disabled={down === undefined || moveLevel.isPending}
        onClick={() => void move(down)}
      >
        <ArrowDownIcon aria-hidden />
      </IconButton>
      <DeleteLevel workspaceId={workspaceId} levels={levels} level={level} scope={scope} />
    </li>
  );
}

/** A level's color, as a dot that opens a menu of the others. */
function LevelColorMenu({ workspaceId, level }: { workspaceId: string; level: Level }) {
  const updateLevel = useUpdateLevel(workspaceId);
  const label = `Color of ${level.name}: ${LEVEL_COLOR_NAMES[level.color]}`;

  async function recolor(color: LevelColor): Promise<void> {
    try {
      await updateLevel.mutateAsync({ levelId: level.id, color });
    } catch (error) {
      toast.error(`Could not change the color of ${level.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        disabled={updateLevel.isPending}
        render={<Button variant="ghost" size="icon-sm" />}
      >
        <ColorDot color={level.color} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-36">
        <DropdownMenuRadioGroup
          value={level.color}
          onValueChange={(color: string) => void recolor(choiceOf(color, LEVEL_COLORS))}
        >
          {LEVEL_COLORS.map((color) => (
            <DropdownMenuRadioItem key={color} value={color}>
              <ColorDot color={color} />
              {LEVEL_COLOR_NAMES[color]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "None", the choice that leaves cards without a level, as the select keys it. */
const NO_LEVEL = "none";

/** Deletes a level, asking which level its cards move to, or none. */
function DeleteLevel({
  workspaceId,
  levels,
  level,
  scope,
}: {
  workspaceId: string;
  levels: readonly Level[];
  level: Level;
  /** Where cards are rated with it, e.g. "this board". */
  scope: string;
}) {
  const deleteLevel = useDeleteLevel(workspaceId);
  const selectId = useId();
  const others = levels.filter((other) => other.id !== level.id);
  const [replacement, setReplacement] = useState<string>(
    () => defaultReplacement(levels, level.id) ?? NO_LEVEL,
  );
  // The chosen level may have been deleted meanwhile.
  const chosen = others.some((other) => other.id === replacement) ? replacement : NO_LEVEL;
  const items = [
    { value: NO_LEVEL, label: "No level" },
    ...others.map((other) => ({ value: other.id, label: other.name })),
  ];

  async function remove(): Promise<void> {
    const moveCardsTo = chosen === NO_LEVEL ? null : chosen;
    try {
      await deleteLevel.mutateAsync({ levelId: level.id, moveCardsTo });
    } catch (error) {
      toast.error(`Could not delete ${level.name}.`, { description: errorMessage(error) });
      return;
    }
    const movedTo = others.find((other) => other.id === moveCardsTo)?.name;
    toast.success(
      movedTo === undefined
        ? `Deleted ${level.name}. Its cards have no level now.`
        : `Deleted ${level.name}. Its cards are ${movedTo} now.`,
    );
  }

  return (
    <ConfirmButton
      label="Delete"
      ariaLabel={`Delete level ${level.name}`}
      title={`Delete ${level.name}?`}
      description={`Cards rated ${level.name} on ${scope} are rated with the level you choose instead.`}
      details={
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={selectId}>Rate its cards</Label>
          <Select<string>
            items={items}
            value={chosen}
            onValueChange={(value) => setReplacement(value ?? NO_LEVEL)}
          >
            <SelectTrigger id={selectId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
      pending={deleteLevel.isPending}
      onConfirm={() => void remove()}
    />
  );
}
