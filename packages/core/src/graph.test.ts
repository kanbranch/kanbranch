import { describe, expect, it } from "vitest";
import {
  CycleError,
  type Dependency,
  DependencyGraph,
  DuplicateDependencyError,
  DuplicateNodeError,
  UnknownNodeError,
} from "./graph";

type Pair = [prerequisite: string, dependent: string];

function toDependencies(pairs: Pair[]): Dependency[] {
  return pairs.map(([prerequisite, dependent]) => ({ prerequisite, dependent }));
}

function graphOf(nodes: string[], pairs: Pair[]): DependencyGraph {
  return new DependencyGraph({ nodes, dependencies: toDependencies(pairs) });
}

function thrownBy(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the action to throw.");
}

function expectPrerequisitesFirst(order: string[], pairs: Pair[]): void {
  for (const [prerequisite, dependent] of pairs) {
    expect(order.indexOf(prerequisite)).toBeLessThan(order.indexOf(dependent));
  }
}

// a -> b -> d and a -> c -> d
const diamondNodes = ["a", "b", "c", "d"];
const diamondPairs: Pair[] = [
  ["a", "b"],
  ["a", "c"],
  ["b", "d"],
  ["c", "d"],
];

describe("construction", () => {
  it("keeps nodes in the order given", () => {
    expect(graphOf(["c", "a", "b"], []).nodes).toEqual(["c", "a", "b"]);
  });

  it("rejects a dependency on an unknown node", () => {
    const error = thrownBy(() => graphOf(["a"], [["a", "ghost"]]));
    expect(error).toBeInstanceOf(UnknownNodeError);
    expect(error).toMatchObject({ node: "ghost" });
  });

  it("rejects a node given twice", () => {
    expect(() => graphOf(["a", "a"], [])).toThrow(DuplicateNodeError);
  });

  it("rejects a dependency given twice", () => {
    const pairs: Pair[] = [
      ["a", "b"],
      ["a", "b"],
    ];
    expect(() => graphOf(["a", "b"], pairs)).toThrow(DuplicateDependencyError);
  });

  it("accepts cycles so stored data can still be inspected", () => {
    const graph = graphOf(
      ["a", "b"],
      [
        ["a", "b"],
        ["b", "a"],
      ],
    );
    expect(graph.nodes).toEqual(["a", "b"]);
  });
});

describe("prerequisitesOf and dependentsOf", () => {
  const graph = graphOf(diamondNodes, diamondPairs);

  it("return direct neighbours only", () => {
    expect(graph.prerequisitesOf("d")).toEqual(["b", "c"]);
    expect(graph.dependentsOf("a")).toEqual(["b", "c"]);
    expect(graph.prerequisitesOf("a")).toEqual([]);
  });

  it("throw for an unknown node", () => {
    expect(() => graph.prerequisitesOf("ghost")).toThrow(UnknownNodeError);
    expect(() => graph.dependentsOf("ghost")).toThrow(UnknownNodeError);
  });
});

describe("cycleCreatedBy", () => {
  it("allows dependencies that keep the graph acyclic", () => {
    const graph = graphOf(diamondNodes, diamondPairs);
    expect(graph.cycleCreatedBy({ prerequisite: "a", dependent: "d" })).toBeUndefined();
    expect(graph.cycleCreatedBy({ prerequisite: "b", dependent: "c" })).toBeUndefined();
  });

  it("returns the cycle a closing dependency would create", () => {
    const graph = graphOf(
      ["a", "b", "c"],
      [
        ["a", "b"],
        ["b", "c"],
      ],
    );
    expect(graph.cycleCreatedBy({ prerequisite: "c", dependent: "a" })).toEqual([
      "c",
      "a",
      "b",
      "c",
    ]);
  });

  it("treats a node requiring itself as a cycle", () => {
    const graph = graphOf(["a"], []);
    expect(graph.cycleCreatedBy({ prerequisite: "a", dependent: "a" })).toEqual(["a", "a"]);
  });

  it("returns the shortest cycle when several would form", () => {
    const graph = graphOf(
      ["a", "b", "c", "d"],
      [
        ["a", "b"],
        ["b", "c"],
        ["c", "d"],
        ["a", "d"],
      ],
    );
    expect(graph.cycleCreatedBy({ prerequisite: "d", dependent: "a" })).toEqual(["d", "a", "d"]);
  });

  it("throws for an unknown node on either side", () => {
    const graph = graphOf(["a"], []);
    expect(() => graph.cycleCreatedBy({ prerequisite: "ghost", dependent: "a" })).toThrow(
      UnknownNodeError,
    );
    expect(() => graph.cycleCreatedBy({ prerequisite: "a", dependent: "ghost" })).toThrow(
      UnknownNodeError,
    );
  });
});

describe("findCycle", () => {
  it("returns undefined for an acyclic graph", () => {
    expect(graphOf(diamondNodes, diamondPairs).findCycle()).toBeUndefined();
  });

  it("returns an existing cycle in edge direction", () => {
    const graph = graphOf(
      ["a", "b", "c", "x"],
      [
        ["x", "a"],
        ["a", "b"],
        ["b", "c"],
        ["c", "a"],
      ],
    );
    expect(graph.findCycle()).toEqual(["a", "b", "c", "a"]);
  });

  it("finds a node requiring itself", () => {
    expect(graphOf(["a"], [["a", "a"]]).findCycle()).toEqual(["a", "a"]);
  });
});

describe("topologicalOrder", () => {
  it("puts every prerequisite before its dependents", () => {
    const order = graphOf(diamondNodes, diamondPairs).topologicalOrder();
    expect(order).toHaveLength(diamondNodes.length);
    expectPrerequisitesFirst(order, diamondPairs);
  });

  it("orders a larger graph given in reverse", () => {
    const nodes = Array.from({ length: 40 }, (_, index) => `n${index}`);
    const pairs: Pair[] = [];
    for (const [low, lowNode] of nodes.entries()) {
      for (const [high, highNode] of nodes.entries()) {
        if (low < high && (low * 7 + high * 3) % 5 === 0) {
          pairs.push([lowNode, highNode]);
        }
      }
    }

    const order = graphOf(nodes.toReversed(), pairs).topologicalOrder();
    expect(new Set(order)).toEqual(new Set(nodes));
    expectPrerequisitesFirst(order, pairs);
  });

  it("keeps the given order among nodes that are ready together", () => {
    expect(graphOf(["c", "a", "b"], []).topologicalOrder()).toEqual(["c", "a", "b"]);
  });

  it("throws a CycleError that names the cycle", () => {
    const graph = graphOf(
      ["a", "b", "c"],
      [
        ["a", "b"],
        ["b", "c"],
        ["c", "b"],
      ],
    );
    const error = thrownBy(() => graph.topologicalOrder());
    expect(error).toBeInstanceOf(CycleError);
    expect(error).toMatchObject({ cycle: ["b", "c", "b"] });
  });
});
