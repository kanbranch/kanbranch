import type { BoardChange, CardAtChange, CardEdits } from "./board-history";
import { type CardScale, LEVEL_COLOR_NAMES, SCALE_NAMES } from "./card-scales";
import { CATEGORY_TEXT } from "./column-category";
import { LOCK_POLICY_TEXT } from "./lock-policy";
import type { UnlockCondition } from "./unlock-condition";

/** Who made a change, as far as its wording needs. */
export interface HistoryActor {
  readonly name: string;
  readonly kind: "person" | "agent";
}

/**
 * A piece of a line of a board's history: plain text, a name of something on the board (a
 * column, a level, a tag), or a card, which a page may link to.
 */
export type HistoryPart = string | { readonly name: string } | { readonly card: CardAtChange };

/** A line of a board's history, in pieces. */
export type HistoryLine = readonly HistoryPart[];

/** A line as plain text, its cards as `#12 Title`. */
export function lineText(line: HistoryLine): string {
  return line
    .map((part) => {
      if (typeof part === "string") {
        return part;
      }
      return "name" in part ? part.name : `#${part.card.number} ${part.card.title}`;
    })
    .join("");
}

/** Who made a change, as its line starts: their name, agents marked, or "Someone" once gone. */
export function actorText(actor: HistoryActor | undefined): string {
  if (actor === undefined) {
    return "Someone";
  }
  return actor.kind === "agent" ? `${actor.name} (agent)` : actor.name;
}

/** What a change did, to follow who made it: "added #12 Plan to To do". */
export function changeHeadline(change: BoardChange): HistoryLine {
  switch (change.kind) {
    case "cardAdded":
      return ["added ", { card: change.card }, " to ", { name: change.column }];
    case "cardEdited":
      return ["edited ", { card: change.card }];
    case "cardMoved":
      return [
        "moved ",
        { card: change.card },
        " from ",
        { name: change.from },
        " to ",
        { name: change.to },
      ];
    case "cardDeleted":
      return ["deleted ", { card: change.card }];
    case "cardRestored":
      return ["restored ", { card: change.card }, " to ", { name: change.column }];
    case "columnAdded":
      return ["added the column ", { name: change.column }];
    case "columnEdited":
      return change.name !== undefined && change.category === undefined
        ? ["renamed the column ", { name: change.name.from }, " to ", { name: change.name.to }]
        : ["changed the column ", { name: change.column }];
    case "columnDeleted":
      return ["deleted the column ", { name: change.column }];
    case "columnRestored":
      return ["restored the column ", { name: change.column }];
    case "boardEdited":
      return change.name !== undefined && change.lockPolicy === undefined
        ? ["renamed the board to ", { name: change.name.to }]
        : ["changed the board's settings"];
    case "boardLevelsChanged": {
      const scale = scaleText(change.scale);
      return change.own
        ? [`gave the board ${scale} levels of its own`]
        : [`put the board back on the workspace's ${scale} levels`];
    }
    case "levelAdded":
      return [`added the ${scaleText(change.scale)} level `, { name: change.level }];
    case "levelEdited":
      return change.name !== undefined && change.color === undefined
        ? [
            `renamed the ${scaleText(change.scale)} level `,
            { name: change.name.from },
            " to ",
            { name: change.name.to },
          ]
        : [`changed the ${scaleText(change.scale)} level `, { name: change.level }];
    case "levelMoved":
      return [
        `moved the ${scaleText(change.scale)} level `,
        { name: change.level },
        ...(change.before === null ? [" above the others"] : [" below ", { name: change.before }]),
      ];
    case "levelDeleted":
      return [
        `deleted the ${change.own ? "" : "workspace's "}${scaleText(change.scale)} level `,
        { name: change.level },
      ];
    case "levelRestored":
      return [`restored the ${scaleText(change.scale)} level `, { name: change.level }];
    case "tagDeleted":
      return ["deleted the workspace's tag ", { name: change.tag }];
  }
}

/** The details of a change that its headline leaves out, a line each. */
export function changeDetails(change: BoardChange): HistoryLine[] {
  switch (change.kind) {
    case "cardEdited":
      return cardEditLines(change.edits);
    case "columnEdited":
      return change.category === undefined
        ? []
        : [
            ...nameLines(change.name),
            fromTo(
              "Category",
              CATEGORY_TEXT[change.category.from].label,
              CATEGORY_TEXT[change.category.to].label,
            ),
          ];
    case "columnAdded":
      return [[`Category: ${CATEGORY_TEXT[change.category].label}`]];
    case "boardEdited":
      return change.lockPolicy === undefined
        ? []
        : [
            ...nameLines(change.name),
            fromTo(
              "Moving locked cards",
              LOCK_POLICY_TEXT[change.lockPolicy.from].label,
              LOCK_POLICY_TEXT[change.lockPolicy.to].label,
            ),
          ];
    case "levelEdited":
      return change.color === undefined
        ? []
        : [
            ...nameLines(change.name),
            fromTo(
              "Color",
              LEVEL_COLOR_NAMES[change.color.from],
              LEVEL_COLOR_NAMES[change.color.to],
            ),
          ];
    case "levelDeleted":
      return change.cardCount === 0
        ? []
        : [
            change.cardsMovedTo === null
              ? [`${cardsText(change.cardCount)} left without a ${scaleText(change.scale)}`]
              : [`${cardsText(change.cardCount)} moved to `, { name: change.cardsMovedTo }],
          ];
    case "levelRestored":
      return change.cardCount === 0 ? [] : [[`${cardsText(change.cardCount)} rated with it again`]];
    case "tagDeleted":
      return [[`Taken off ${cardsText(change.cardCount)}`]];
    default:
      return [];
  }
}

/** What a scale is called within a sentence. */
function scaleText(scale: CardScale): string {
  return SCALE_NAMES[scale].toLowerCase();
}

function cardsText(count: number): string {
  return count === 1 ? "1 card" : `${count} cards`;
}

/** A rename as a line of details, when the headline doesn't already say it. */
function nameLines(name: { from: string; to: string } | undefined): HistoryLine[] {
  return name === undefined ? [] : [fromTo("Name", { name: name.from }, { name: name.to })];
}

function cardEditLines(edits: CardEdits): HistoryLine[] {
  const lines: HistoryLine[] = [];
  if (edits.title !== undefined) {
    lines.push(fromTo("Title", edits.title.from, edits.title.to));
  }
  if (edits.description !== undefined) {
    lines.push([
      edits.description.from === "" ? "Wrote the description" : "Changed the description",
    ]);
  }
  if (edits.unlockCondition !== undefined) {
    lines.push([ruleChangeText(edits.unlockCondition.from, edits.unlockCondition.to)]);
  }
  for (const scale of ["priority", "complexity"] as const) {
    const change = edits[scale];
    if (change !== undefined) {
      lines.push(fromTo(SCALE_NAMES[scale], levelPart(change.from), levelPart(change.to)));
    }
  }
  if (edits.tags !== undefined) {
    lines.push(
      setLine(
        "Tags",
        edits.tags.added.map((name) => ({ name })),
        edits.tags.removed.map((name) => ({ name })),
      ),
    );
  }
  if (edits.prerequisites !== undefined) {
    lines.push(
      setLine(
        "Prerequisites",
        edits.prerequisites.added.map((card) => ({ card })),
        edits.prerequisites.removed.map((card) => ({ card })),
      ),
    );
  }
  return lines;
}

function ruleChangeText(from: UnlockCondition | null, to: UnlockCondition | null): string {
  if (from === null) {
    return "Set a custom unlock rule";
  }
  return to === null ? "Went back to the default unlock rule" : "Changed the unlock rule";
}

function levelPart(level: string | null): HistoryPart {
  return level === null ? "none" : { name: level };
}

function fromTo(label: string, from: HistoryPart, to: HistoryPart): HistoryLine {
  return [`${label}: `, from, " → ", to];
}

/** "Tags: added ui, bug; removed docs", leaving out a side that is empty. */
function setLine(
  label: string,
  added: readonly HistoryPart[],
  removed: readonly HistoryPart[],
): HistoryLine {
  const sides = [
    ...(added.length === 0 ? [] : [["added ", ...listed(added)]]),
    ...(removed.length === 0 ? [] : [["removed ", ...listed(removed)]]),
  ];
  return [`${label}: `, ...sides.flatMap((side, index) => (index === 0 ? side : ["; ", ...side]))];
}

function listed(parts: readonly HistoryPart[]): HistoryPart[] {
  return parts.flatMap((part, index) => (index === 0 ? [part] : [", ", part]));
}
