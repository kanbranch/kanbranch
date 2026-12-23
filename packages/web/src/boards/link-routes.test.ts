import type { Dependency } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { routeLinks } from "./link-routes";
import { CARD_NODE_SIZE, edgeIdOf, type Point } from "./tree-shape";

const link = (prerequisiteId: string, dependentId: string): Dependency => ({
  prerequisiteId,
  dependentId,
});

function routeOf(
  cards: Record<string, Point>,
  wanted: Dependency,
  others: readonly Dependency[] = [],
): readonly Point[] {
  const route = routeLinks(cards, [...others, wanted])[edgeIdOf(wanted)];
  if (route === undefined) throw new Error("The link has no route.");
  return route;
}

/** Whether a segment of `route` passes over the inside of a card at `card`. */
function crosses(route: readonly Point[], card: Point): boolean {
  return route.slice(1).some((to, index) => {
    const from = route[index] ?? to;
    return (
      Math.max(from.x, to.x) > card.x &&
      Math.min(from.x, to.x) < card.x + CARD_NODE_SIZE.width &&
      Math.max(from.y, to.y) > card.y &&
      Math.min(from.y, to.y) < card.y + CARD_NODE_SIZE.height
    );
  });
}

describe("routeLinks", () => {
  it("goes straight between cards in a row", () => {
    expect(routeOf({ a: { x: 0, y: 0 }, b: { x: 340, y: 0 } }, link("a", "b"))).toEqual([
      { x: 240, y: 38 },
      { x: 340, y: 38 },
    ]);
  });

  it("bends once down and once along between cards at other heights", () => {
    const route = routeOf({ a: { x: 0, y: 0 }, b: { x: 340, y: 200 } }, link("a", "b"));
    expect(route).toHaveLength(4);
    expect(route.at(0)).toEqual({ x: 240, y: 38 });
    expect(route.at(-1)).toEqual({ x: 340, y: 238 });
  });

  it("goes around the cards between", () => {
    const cards = { a: { x: 0, y: 0 }, between: { x: 340, y: 0 }, b: { x: 680, y: 0 } };
    const route = routeOf(cards, link("a", "b"));
    expect(crosses(route, cards.between)).toBe(false);
  });

  it("reaches a card left of the one it requires without crossing either", () => {
    const cards = { a: { x: 400, y: 0 }, b: { x: 0, y: 0 } };
    const route = routeOf(cards, link("a", "b"));
    expect(crosses(route, cards.a) || crosses(route, cards.b)).toBe(false);
  });

  it("gives links of the same card points of their own, in the order of the other cards", () => {
    const cards = { a: { x: 0, y: 100 }, top: { x: 340, y: 0 }, bottom: { x: 340, y: 200 } };
    const routes = routeLinks(cards, [link("a", "bottom"), link("a", "top")]);
    const leaves = (id: string) => routes[`a->${id}`]?.[0]?.y ?? Number.NaN;
    expect(leaves("bottom") - leaves("top")).toBe(10);
  });

  it("keeps links of different cards on lines of their own", () => {
    const cards = {
      a: { x: 0, y: 0 },
      b: { x: 0, y: 100 },
      c: { x: 340, y: 200 },
      d: { x: 340, y: 300 },
    };
    const routes = routeLinks(cards, [link("a", "c"), link("b", "d")]);
    expect(routes["a->c"]?.[1]?.x).not.toBe(routes["b->d"]?.[1]?.x);
  });

  it("leaves out links of cards that have no place", () => {
    expect(routeLinks({ a: { x: 0, y: 0 } }, [link("a", "b")])).toEqual({});
  });

  it("routes a big board quickly", () => {
    const ids = Array.from({ length: 200 }, (_, index) => `card-${index}`);
    const cards = Object.fromEntries(
      ids.map((id, index) => [id, { x: (index % 15) * 340, y: Math.floor(index / 15) * 120 }]),
    );
    const links = ids.flatMap((id, index) =>
      [ids[index + 1], ids[(index * 7) % 200]].flatMap((other) =>
        other === undefined || other === id ? [] : [link(id, other)],
      ),
    );
    const start = performance.now();
    routeLinks(cards, links);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
