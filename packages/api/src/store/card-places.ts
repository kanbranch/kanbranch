import { cardPlaces, cards, type Database } from "@kanbranch/db";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { Positioned } from "../positions";
import type { CardRow } from "./cards";

/** Where one person put a card: in their order of its column, and in the tree. */
export interface CardPlace {
  /** Null when they haven't placed it since it came into its column. */
  readonly position: string | null;
  readonly treeX: number | null;
  readonly treeY: number | null;
}

/** A card as one person sees it: with where they put it. */
export type ViewedCardRow = CardRow & CardPlace;

/** Whose places a write changes, on which board. */
export interface PlaceOwner {
  readonly userId: string;
  readonly boardId: string;
}

const NOWHERE: CardPlace = { position: null, treeX: null, treeY: null };

/** The columns of `cardPlaces` a card viewed by someone adds to its row. */
export const PLACE_COLUMNS = {
  position: cardPlaces.position,
  treeX: cardPlaces.treeX,
  treeY: cardPlaces.treeY,
};

/** Joins each card to where `userId` put it, for `PLACE_COLUMNS`. */
export function placesOf(userId: string): SQL {
  return sql`${cardPlaces.cardId} = ${cards.id} and ${cardPlaces.userId} = ${userId}`;
}

/**
 * The order people see a column's cards in: first those they haven't placed, newest arrival
 * first, then those they placed, by their place.
 */
export const VIEW_ORDER: SQL[] = [
  sql`${cardPlaces.position} asc nulls first`,
  sql`${cards.arrivedAt} desc`,
  sql`${cards.number} desc`,
];

/** `card` with where `userId` put it. */
export async function viewedBy(
  db: Database,
  card: CardRow,
  userId: string,
): Promise<ViewedCardRow> {
  const [place] = await db
    .select(PLACE_COLUMNS)
    .from(cardPlaces)
    .where(and(eq(cardPlaces.cardId, card.id), eq(cardPlaces.userId, userId)));
  return { ...card, ...(place ?? NOWHERE) };
}

/**
 * Gives cards of the owner's board new places in their order of their columns. Cards no longer
 * on the board are passed over.
 */
export async function setOwnPositions(
  db: Database,
  { userId, boardId }: PlaceOwner,
  positions: readonly Positioned[],
): Promise<void> {
  if (positions.length === 0) {
    return;
  }
  const rows = sql.join(
    positions.map(({ id, position }) => sql`(${id}::uuid, ${position})`),
    sql`, `,
  );
  await db.execute(
    sql`insert into ${cardPlaces} (user_id, card_id, board_id, workspace_id, position)
      select ${userId}::uuid, ${cards.id}, ${cards.boardId}, ${cards.workspaceId}, arranged.position
      from (values ${rows}) as arranged(id, position)
      join ${cards} on ${cards.id} = arranged.id and ${cards.boardId} = ${boardId}::uuid
      on conflict (user_id, card_id) do update set position = excluded.position`,
  );
}

/**
 * Forgets where everyone put the card in their order of its column, as when it comes into
 * another, so they see it first there.
 */
export async function forgetPositions(db: Database, cardId: string): Promise<void> {
  await db.update(cardPlaces).set({ position: null }).where(eq(cardPlaces.cardId, cardId));
}

/** Where a card goes in the tree view, or null to let the tree place it. */
export interface TreeSpotRow {
  readonly cardId: string;
  readonly spot: { readonly x: number; readonly y: number } | null;
}

/**
 * Puts cards of the owner's board in new places in their tree. Cards that are not on the board
 * are passed over.
 *
 * @returns The ids of the cards placed.
 */
export async function setOwnTreeSpots(
  db: Database,
  { userId, boardId }: PlaceOwner,
  spots: readonly TreeSpotRow[],
): Promise<string[]> {
  if (spots.length === 0) {
    return [];
  }
  const rows = sql.join(
    spots.map(
      ({ cardId, spot }) =>
        sql`(${cardId}::uuid, ${spot?.x ?? null}::int, ${spot?.y ?? null}::int)`,
    ),
    sql`, `,
  );
  const placed = await db.execute<{ id: string }>(
    sql`insert into ${cardPlaces} (user_id, card_id, board_id, workspace_id, tree_x, tree_y)
      select ${userId}::uuid, ${cards.id}, ${cards.boardId}, ${cards.workspaceId}, placed.x, placed.y
      from (values ${rows}) as placed(id, x, y)
      join ${cards} on ${cards.id} = placed.id and ${cards.boardId} = ${boardId}::uuid
      on conflict (user_id, card_id) do update set tree_x = excluded.tree_x, tree_y = excluded.tree_y
      returning card_id as id`,
  );
  return placed.map(({ id }) => id);
}
