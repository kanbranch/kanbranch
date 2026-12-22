import type { CardAtChange, CardEdits, SetChange, ValueChange } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { canonicalJson } from "./card-revision";
import type { CardRow } from "./store/cards";
import { recordChange } from "./store/history";
import { type BoardScales, listBoardScales } from "./store/scales";

/** The fields of a card an edit compares. */
type EditableFields = Pick<
  CardRow,
  "title" | "description" | "unlockCondition" | "priorityId" | "complexityId"
>;

/** A card as its board's history names it, with its title now. */
export function cardAtChange(card: Pick<CardRow, "id" | "number" | "title">): CardAtChange {
  return { id: card.id, number: card.number, title: card.title };
}

/** The change from `from` to `to`, or undefined when they are the same. */
export function valueChange<Value>(
  from: Value,
  to: Value,
  same: (from: Value, to: Value) => boolean = Object.is,
): ValueChange<Value> | undefined {
  return same(from, to) ? undefined : { from, to };
}

/**
 * The ids `after` has that `before` lacks and the other way round, each as `itemOf` gives it, or
 * undefined when they hold the same ids. Ids `itemOf` doesn't know are left out.
 */
export function setChange<Item>(
  before: readonly string[],
  after: readonly string[],
  itemOf: (id: string) => Item | undefined,
): SetChange<Item> | undefined {
  const added = after.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !after.includes(id));
  if (added.length === 0 && removed.length === 0) {
    return undefined;
  }
  const items = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const item = itemOf(id);
      return item === undefined ? [] : [item];
    });
  return { added: items(added), removed: items(removed) };
}

/** The name of each level of a board's scales, by id. */
export function levelNamesOf(scales: BoardScales): ReadonlyMap<string, string> {
  return new Map(
    Object.values(scales).flatMap((scale) => scale.levels.map(({ id, name }) => [id, name])),
  );
}

/**
 * What an edit changed of a card's own fields, from the card before and after it: its title,
 * description, unlock rule and levels, named as `levelNames` names them. Moves are changes of
 * their own, so its column and place are left out.
 */
export function cardFieldEdits(
  before: EditableFields,
  after: EditableFields,
  levelNames: ReadonlyMap<string, string>,
): CardEdits {
  const levelName = (id: string | null) => (id === null ? null : (levelNames.get(id) ?? null));
  return withoutUnchanged({
    title: valueChange(before.title, after.title),
    description: valueChange(before.description, after.description),
    unlockCondition: valueChange(
      before.unlockCondition,
      after.unlockCondition,
      (from, to) => canonicalJson(from) === canonicalJson(to),
    ),
    priority: valueChange(levelName(before.priorityId), levelName(after.priorityId)),
    complexity: valueChange(levelName(before.complexityId), levelName(after.complexityId)),
  });
}

/** Whether `changes`, without the parts that stayed as they were, changed anything. */
export function changesAnything(changes: object): boolean {
  return Object.keys(changes).length > 0;
}

/** `changes` without the parts that stayed as they were. */
export function withoutUnchanged<Changes extends object>(changes: Changes): Changes {
  return Object.fromEntries(
    Object.entries(changes).filter(([, change]) => change !== undefined),
  ) as Changes;
}

/**
 * Adds an edit of a card to its board's history, made by `actorId`: what changed of its own
 * fields from `before` to `after`, plus the `edits` the caller found itself, such as its tags and
 * prerequisites. Records nothing when nothing changed. Run it in the edit's transaction.
 */
export async function recordCardEdit(
  db: Database,
  actorId: string,
  before: CardRow,
  after: CardRow,
  edits: CardEdits = {},
): Promise<void> {
  const board = { id: after.boardId, workspaceId: after.workspaceId };
  const levelsChanged =
    before.priorityId !== after.priorityId || before.complexityId !== after.complexityId;
  const levelNames = levelsChanged
    ? levelNamesOf(await listBoardScales(db, board))
    : new Map<string, string>();
  const allEdits = { ...cardFieldEdits(before, after, levelNames), ...withoutUnchanged(edits) };
  if (changesAnything(allEdits)) {
    await recordChange(db, board, actorId, {
      kind: "cardEdited",
      card: cardAtChange(after),
      edits: allEdits,
    });
  }
}
