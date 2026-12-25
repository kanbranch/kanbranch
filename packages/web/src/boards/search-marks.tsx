import type { Card } from "@kanbranch/api-client";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { isTagFiltering, passesTagFilter, type TagFilter } from "@/tags/tags";
import {
  currentMatch,
  type SearchStep,
  sameOrder,
  searchMatches,
  searchStatus,
  searchWordsOf,
  steppedMatch,
} from "./board-search";
import { fadesHiddenCards, type HiddenColumns, NO_HIDDEN_COLUMNS } from "./hidden-columns";

/** A match to bring into sight: a new object each time, the same card again included. */
interface RevealedMatch {
  readonly cardId: string;
}

/** What a board view shows of its page's card search. */
export interface SearchMarks {
  /**
   * Whether the search has words, its tag filter leaves cards out or the view shows hidden
   * columns' cards faint, so the cards that don't match fade.
   */
  readonly searching: boolean;
  readonly matches: ReadonlySet<string>;
  /** The match the search is on, which the view outlines. */
  readonly current: string | undefined;
  /** The match the view brings into sight, whenever this changes. */
  readonly revealed: RevealedMatch | undefined;
  /** Tells the search the order the view shows the board's cards in, its matches' order. */
  readonly showOrder: (cardIds: readonly string[]) => void;
}

/** Always the same, so the cards don't render again when their order changes without a search. */
const NO_MATCHES: readonly string[] = [];

const NO_SEARCH: SearchMarks = {
  searching: false,
  matches: new Set(),
  current: undefined,
  revealed: undefined,
  showOrder: () => {},
};

const SearchMarksContext = createContext<SearchMarks>(NO_SEARCH);

/** A card search on a board's page: what its views show, and what its field shows and does. */
export interface BoardSearch {
  readonly marks: SearchMarks;
  /** Whether the search has words, which it steps through. */
  readonly searching: boolean;
  /** Where the search is, e.g. "2 of 5". */
  readonly status: string;
  readonly matchCount: number;
  /** Goes to the next match, or back to the one before, going round at either end. */
  readonly step: (step: SearchStep) => void;
}

/**
 * Searches a board's `cards` for the words of `query`, among those `tagFilter` shows, outside the
 * columns the view hides (`hidden`), in the order the view shows them, starting at the first
 * match. Give `marks` to the view through `SearchMarksProvider`. Without words, every card the
 * filters keep matches, and the search is on none of them.
 */
export function useBoardSearch(
  cards: readonly Card[],
  query: string,
  tagFilter: TagFilter,
  hidden: HiddenColumns = NO_HIDDEN_COLUMNS,
): BoardSearch {
  const words = useMemo(() => searchWordsOf(query), [query]);
  const searching = words.length > 0;
  const marking = searching || isTagFiltering(tagFilter) || fadesHiddenCards(hidden);
  const [shownOrder, setShownOrder] = useState<readonly string[]>([]);
  const [picked, setPicked] = useState<RevealedMatch | undefined>(undefined);
  if (!searching && picked !== undefined) {
    setPicked(undefined);
  }
  const matches = useMemo(
    () =>
      marking
        ? searchMatches(
            cards.filter(
              (card) => passesTagFilter(card, tagFilter) && !hidden.ids.has(card.columnId),
            ),
            shownOrder,
            words,
          )
        : NO_MATCHES,
    [marking, cards, tagFilter, hidden, shownOrder, words],
  );
  const current = searching ? currentMatch(matches, picked?.cardId) : undefined;
  const reachedByTyping = useMemo(
    () => (current === undefined ? undefined : { cardId: current }),
    [current],
  );
  const revealed = picked !== undefined && picked.cardId === current ? picked : reachedByTyping;

  const showOrder = useCallback(
    (cardIds: readonly string[]) =>
      setShownOrder((shown) => (sameOrder(shown, cardIds) ? shown : cardIds)),
    [],
  );
  const marks = useMemo<SearchMarks>(
    () => ({ searching: marking, matches: new Set(matches), current, revealed, showOrder }),
    [marking, matches, current, revealed, showOrder],
  );

  return {
    marks,
    searching,
    status: searchStatus(matches, current),
    matchCount: matches.length,
    step: (step) => {
      const next = steppedMatch(matches, current, step);
      if (next !== undefined) {
        setPicked({ cardId: next });
      }
    },
  };
}

export function SearchMarksProvider({
  marks,
  children,
}: {
  marks: SearchMarks;
  children: ReactNode;
}) {
  return <SearchMarksContext value={marks}>{children}</SearchMarksContext>;
}

/** How a card shows in its page's search. */
type SearchMark = "current" | "match" | "other";

/**
 * The attributes that tell how the card `cardId` shows in its page's search, which index.css
 * styles: none without a search.
 */
export function useSearchMark(cardId: string): { "data-search"?: SearchMark } {
  const { searching, matches, current } = useContext(SearchMarksContext);
  if (!searching) {
    return {};
  }
  return {
    "data-search": cardId === current ? "current" : matches.has(cardId) ? "match" : "other",
  };
}

/** Tells the page's search the order this view shows its cards in, before the browser paints. */
export function useShownOrder(cardIds: readonly string[]): void {
  const { showOrder } = useContext(SearchMarksContext);
  useLayoutEffect(() => showOrder(cardIds));
}

/** Brings the search's current match into sight through `reveal`, each time the search goes to one. */
export function useRevealMatch(reveal: (cardId: string) => void): void {
  const { revealed } = useContext(SearchMarksContext);
  const onRevealed = useEffectEvent((cardId: string) => reveal(cardId));
  useEffect(() => {
    if (revealed !== undefined) {
      onRevealed(revealed.cardId);
    }
  }, [revealed]);
}
