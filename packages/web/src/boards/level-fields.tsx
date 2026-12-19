import type { BoardDetail, CardScale } from "@kanbranch/api-client";
import { CARD_SCALES } from "@kanbranch/core";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SCALE_NAMES } from "./card-levels";

/** The value of the option for no level. */
const NONE = "";

/**
 * The part of a card's form that picks its priority and complexity from its board's levels, or
 * none. A scale without levels isn't offered.
 */
export function LevelFields({
  board,
  levels,
  onChange,
}: {
  board: BoardDetail;
  /** The level the form has for each scale, or null for none. */
  levels: Readonly<Record<CardScale, string | null>>;
  onChange: (kind: CardScale, levelId: string | null) => void;
}) {
  const offered = CARD_SCALES.filter((kind) => board.scales[kind].levels.length > 0);
  if (offered.length === 0) {
    return null;
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {offered.map((kind) => (
        <LevelField
          key={kind}
          board={board}
          kind={kind}
          levelId={levels[kind]}
          onChange={(levelId) => onChange(kind, levelId)}
        />
      ))}
    </div>
  );
}

function LevelField({
  board,
  kind,
  levelId,
  onChange,
}: {
  board: BoardDetail;
  kind: CardScale;
  levelId: string | null;
  onChange: (levelId: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{SCALE_NAMES[kind]}</Label>
      <NativeSelect
        id={id}
        className="w-full"
        value={levelId ?? NONE}
        onChange={(event) => onChange(event.target.value === NONE ? null : event.target.value)}
      >
        <NativeSelectOption value={NONE}>None</NativeSelectOption>
        {board.scales[kind].levels.map((level) => (
          <NativeSelectOption key={level.id} value={level.id}>
            {level.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
