/** A "dependent requires prerequisite" relation between two nodes of a board. */
export interface Dependency<Id extends string = string> {
  readonly prerequisite: Id;
  readonly dependent: Id;
}

export interface DependencyGraphInput<Id extends string = string> {
  readonly nodes: Iterable<Id>;
  readonly dependencies: Iterable<Dependency<Id>>;
}

/** Base class for every error raised by graph operations. */
export class GraphError extends Error {
  override name = "GraphError";
}

export class UnknownNodeError extends GraphError {
  override name = "UnknownNodeError";
  readonly node: string;

  constructor(node: string) {
    super(`Node "${node}" is not in the graph.`);
    this.node = node;
  }
}

export class DuplicateNodeError extends GraphError {
  override name = "DuplicateNodeError";
  readonly node: string;

  constructor(node: string) {
    super(`Node "${node}" appears more than once.`);
    this.node = node;
  }
}

export class DuplicateDependencyError extends GraphError {
  override name = "DuplicateDependencyError";
  readonly dependency: Dependency;

  constructor(dependency: Dependency) {
    super(
      `Dependency "${dependency.prerequisite}" -> "${dependency.dependent}" appears more than once.`,
    );
    this.dependency = dependency;
  }
}

export class CycleError extends GraphError {
  override name = "CycleError";
  /** Nodes along the cycle in edge direction, with the first node repeated at the end. */
  readonly cycle: readonly string[];

  constructor(cycle: readonly string[]) {
    super(`Dependencies form a cycle: ${cycle.join(" -> ")}.`);
    this.cycle = cycle;
  }
}

/**
 * Directed graph of "dependent requires prerequisite" relations between the nodes of a board.
 *
 * The same class runs in the browser for instant feedback and on the server as the final
 * check, so both always agree on what is a valid board.
 *
 * Construction only checks that dependencies point at known nodes and are not repeated. Cycles
 * are accepted so stored data can still be inspected; `findCycle` and `topologicalOrder`
 * report them.
 *
 * Cycles are returned as node lists in edge direction, first node repeated at the end:
 * `["a", "b", "a"]` means a -> b -> a.
 *
 * @throws UnknownNodeError if a dependency references a node that was not given.
 * @throws DuplicateNodeError if a node is given twice.
 * @throws DuplicateDependencyError if a dependency is given twice.
 *
 * @example
 * const graph = new DependencyGraph({
 *   nodes: ["design", "build"],
 *   dependencies: [{ prerequisite: "design", dependent: "build" }],
 * });
 * graph.cycleCreatedBy({ prerequisite: "build", dependent: "design" });
 * // ["build", "design", "build"]
 */
export class DependencyGraph<Id extends string = string> {
  readonly #prerequisites = new Map<Id, Set<Id>>();
  readonly #dependents = new Map<Id, Set<Id>>();

  constructor({ nodes, dependencies }: DependencyGraphInput<Id>) {
    for (const node of nodes) {
      if (this.#prerequisites.has(node)) {
        throw new DuplicateNodeError(node);
      }
      this.#prerequisites.set(node, new Set());
      this.#dependents.set(node, new Set());
    }

    for (const dependency of dependencies) {
      const prerequisites = this.#prerequisiteSet(dependency.dependent);
      const dependents = this.#dependentSet(dependency.prerequisite);
      if (prerequisites.has(dependency.prerequisite)) {
        throw new DuplicateDependencyError(dependency);
      }
      prerequisites.add(dependency.prerequisite);
      dependents.add(dependency.dependent);
    }
  }

  /** All nodes, in the order they were given. */
  get nodes(): Id[] {
    return [...this.#prerequisites.keys()];
  }

  has(node: Id): boolean {
    return this.#prerequisites.has(node);
  }

  /**
   * Nodes that `node` directly requires, in the order the dependencies were given.
   *
   * @throws UnknownNodeError if `node` is not in the graph.
   */
  prerequisitesOf(node: Id): Id[] {
    return [...this.#prerequisiteSet(node)];
  }

  /**
   * Nodes that directly require `node`, in the order the dependencies were given.
   *
   * @throws UnknownNodeError if `node` is not in the graph.
   */
  dependentsOf(node: Id): Id[] {
    return [...this.#dependentSet(node)];
  }

  /**
   * The cycle that adding `dependency` would create, or `undefined` if it is safe to add.
   *
   * Returns the shortest such cycle, so error messages and highlights stay small. A node that
   * requires itself is a cycle of one: `["a", "a"]`.
   *
   * @throws UnknownNodeError if either node is not in the graph.
   */
  cycleCreatedBy(dependency: Dependency<Id>): Id[] | undefined {
    const pathBack = this.#shortestPath(dependency.dependent, dependency.prerequisite);
    return pathBack === undefined ? undefined : [dependency.prerequisite, ...pathBack];
  }

  /** Any cycle already in the graph, or `undefined` if the graph is acyclic. */
  findCycle(): Id[] | undefined {
    const visitState = new Map<Id, "visiting" | "visited">();

    for (const start of this.#prerequisites.keys()) {
      if (visitState.has(start)) {
        continue;
      }

      // Iterative depth-first search: `stack` is the current path, each entry with the
      // dependents still left to explore from it.
      const stack: { node: Id; unexplored: Iterator<Id> }[] = [];
      const enter = (node: Id): void => {
        visitState.set(node, "visiting");
        stack.push({ node, unexplored: this.#dependentSet(node).values() });
      };

      enter(start);
      for (let top = stack.at(-1); top !== undefined; top = stack.at(-1)) {
        const next = top.unexplored.next();
        if (next.done) {
          visitState.set(top.node, "visited");
          stack.pop();
          continue;
        }

        const state = visitState.get(next.value);
        if (state === "visiting") {
          const path = stack.map((entry) => entry.node);
          return [...path.slice(path.indexOf(next.value)), next.value];
        }
        if (state === undefined) {
          enter(next.value);
        }
      }
    }

    return undefined;
  }

  /**
   * All nodes ordered so every prerequisite comes before its dependents.
   *
   * The order is deterministic: among nodes that are ready at the same time, the one given
   * first comes first.
   *
   * @throws CycleError if the graph has a cycle, since no such order exists then.
   */
  topologicalOrder(): Id[] {
    const remainingPrerequisites = new Map<Id, number>();
    const order: Id[] = [];
    for (const [node, prerequisites] of this.#prerequisites) {
      remainingPrerequisites.set(node, prerequisites.size);
      if (prerequisites.size === 0) {
        order.push(node);
      }
    }

    // `order` doubles as the work queue: nodes appended here are visited by this same loop.
    for (const node of order) {
      for (const dependent of this.#dependentSet(node)) {
        const remaining = getOrThrow(remainingPrerequisites, dependent) - 1;
        remainingPrerequisites.set(dependent, remaining);
        if (remaining === 0) {
          order.push(dependent);
        }
      }
    }

    if (order.length < this.#prerequisites.size) {
      const cycle = this.findCycle();
      if (cycle === undefined) {
        throw new Error("Topological sort stalled but no cycle was found; graph state is corrupt.");
      }
      throw new CycleError(cycle);
    }
    return order;
  }

  /** Breadth-first search along dependent edges. Includes both ends; `[from]` when equal. */
  #shortestPath(from: Id, to: Id): Id[] | undefined {
    this.#prerequisiteSet(to);

    const cameFrom = new Map<Id, Id | undefined>([[from, undefined]]);
    const queue: Id[] = [from];
    // `queue` grows while this loop walks it.
    for (const node of queue) {
      if (node === to) {
        const path: Id[] = [];
        for (let step: Id | undefined = to; step !== undefined; step = cameFrom.get(step)) {
          path.push(step);
        }
        return path.reverse();
      }
      for (const dependent of this.#dependentSet(node)) {
        if (!cameFrom.has(dependent)) {
          cameFrom.set(dependent, node);
          queue.push(dependent);
        }
      }
    }
    return undefined;
  }

  #prerequisiteSet(node: Id): Set<Id> {
    return getOrThrow(this.#prerequisites, node);
  }

  #dependentSet(node: Id): Set<Id> {
    return getOrThrow(this.#dependents, node);
  }
}

function getOrThrow<Id extends string, Value>(map: ReadonlyMap<Id, Value>, node: Id): Value {
  const value = map.get(node);
  if (value === undefined) {
    throw new UnknownNodeError(node);
  }
  return value;
}
