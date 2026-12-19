import type { BoardDetail, Card } from "@kanbranch/api-client";
import { XIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { focusMark, useFocusMarks } from "@/components/use-focus-marks";
import { placedCard } from "./board-lanes";
import { cardLabel, isPendingCard } from "./card-edits";
import { CardLine } from "./card-line";
import { type PrerequisiteOption, prerequisiteOptions } from "./prerequisite-edits";

/** The focus mark of the field that adds prerequisites. Rows use their card's id. */
const PICKER = "prerequisite-picker";

/**
 * The part of a card's form that lists the cards it requires, removes them and adds others from
 * a searchable list, all by keyboard too. Cards that would close a loop are listed but refused.
 */
export function PrerequisiteFields({
  board,
  card,
  prerequisiteIds,
  leftOut,
  onAdd,
  onRemove,
}: {
  board: BoardDetail;
  card: Card;
  /** What the form has now, saved or not. */
  prerequisiteIds: readonly string[];
  /** Those the card's custom rule doesn't name, so the card doesn't wait on them. */
  leftOut: ReadonlySet<string>;
  onAdd: (cardId: string) => void;
  onRemove: (cardId: string) => void;
}) {
  const { containerRef, focusAfterRender } = useFocusMarks<HTMLElement>();
  const prerequisites = prerequisiteIds.flatMap((id) => placedCard(board, id) ?? []);

  function remove(index: number, cardId: string): void {
    const neighbor = prerequisites[index + 1] ?? prerequisites[index - 1];
    focusAfterRender(neighbor?.card.id ?? PICKER);
    onRemove(cardId);
  }

  return (
    <section
      ref={containerRef}
      aria-labelledby="prerequisites"
      className="flex flex-col gap-3 border-t pt-4"
    >
      <h3 id="prerequisites" className="font-medium">
        Prerequisites
      </h3>
      {prerequisites.length > 0 && (
        <ul aria-labelledby="prerequisites" className="flex flex-col gap-1">
          {prerequisites.map((placed, index) => (
            <li key={placed.card.id} className="flex items-center gap-2">
              <CardLine
                placed={placed}
                detail={leftOut.has(placed.card.id) ? "Not in the rule" : undefined}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Stop requiring "${placed.card.title}"`}
                {...focusMark(placed.card.id)}
                onClick={() => remove(index, placed.card.id)}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <PrerequisitePicker
        board={board}
        card={card}
        prerequisiteIds={prerequisiteIds}
        onAdd={onAdd}
      />
    </section>
  );
}

function PrerequisitePicker({
  board,
  card,
  prerequisiteIds,
  onAdd,
}: {
  board: BoardDetail;
  card: Card;
  prerequisiteIds: readonly string[];
  onAdd: (cardId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const options = useMemo(
    () =>
      prerequisiteOptions(board, card.id, prerequisiteIds).filter(
        ({ placed }) => !isPendingCard(placed.card.id),
      ),
    [board, card.id, prerequisiteIds],
  );

  return (
    <Combobox
      items={options}
      // Typing finds cards by number too, as the list shows it.
      itemToStringLabel={(option: PrerequisiteOption) => cardLabel(option.placed.card)}
      autoHighlight
      // It picks a card to add and starts over, so nothing stays selected in it.
      value={null}
      onValueChange={(option) => {
        if (option !== null) {
          onAdd(option.placed.card.id);
        }
      }}
      inputValue={search}
      onInputValueChange={(value, { reason }) => setSearch(reason === "item-press" ? "" : value)}
      onOpenChange={(open) => {
        if (!open) {
          setSearch("");
        }
      }}
    >
      <ComboboxInput
        aria-label="Add a prerequisite"
        placeholder="Add a card this one requires..."
        {...focusMark(PICKER)}
        onKeyDown={(event) => {
          // Enter picks a card here. With none to pick, it would save the form.
          if (event.key === "Enter") {
            event.preventDefault();
          }
        }}
      />
      <ComboboxContent>
        <ComboboxEmpty>No other cards found.</ComboboxEmpty>
        <ComboboxList>
          {(option: PrerequisiteOption) => (
            <ComboboxItem
              key={option.placed.card.id}
              value={option}
              disabled={option.closesLoop}
              className="pr-1.5"
            >
              <CardLine
                placed={option.placed}
                detail={option.closesLoop ? "Would close a loop" : undefined}
              />
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
