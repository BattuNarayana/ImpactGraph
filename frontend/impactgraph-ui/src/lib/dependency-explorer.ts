export type Direction = "dependencies" | "dependents";
export type ExplorerEdge = { id: string; source: string; target: string };
type Neighbor<E> = { peer: string; edge: E };
export const BRANCH_PAGE_SIZE = 12;

export function buildDependencyIndex<E extends ExplorerEdge>(
  nodeIds: Iterable<string>,
  edges: readonly E[],
) {
  const nodes = new Set(nodeIds);
  const dependencies = new Map<string, Neighbor<E>[]>();
  const dependents = new Map<string, Neighbor<E>[]>();
  const pairs = new Set<string>();

  function append(index: Map<string, Neighbor<E>[]>, id: string, neighbor: Neighbor<E>) {
    const list = index.get(id);
    if (list) list.push(neighbor);
    else index.set(id, [neighbor]);
  }

  for (const edge of edges) {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) continue;
    const key = JSON.stringify([edge.source, edge.target]);
    if (pairs.has(key)) continue;
    pairs.add(key);
    append(dependencies, edge.source, { peer: edge.target, edge });
    append(dependents, edge.target, { peer: edge.source, edge });
  }

  for (const index of [dependencies, dependents]) {
    for (const list of index.values()) list.sort((a, b) => a.peer.localeCompare(b.peer));
  }

  return { nodes, dependencies, dependents };
}

export type BranchLimits = ReadonlyMap<string, number>;

export function branchKey(nodeId: string, direction: Direction): string {
  return JSON.stringify([nodeId, direction]);
}

export function visibleNeighborhood<E extends ExplorerEdge>(
  index: ReturnType<typeof buildDependencyIndex<E>>,
  root: string | null,
  limits: BranchLimits,
) {
  if (root === null || !index.nodes.has(root)) {
    return { nodeIds: [] as string[], edges: [] as E[] };
  }

  const seenNodes = new Set([root]);
  const seenEdges = new Map<string, E>();
  const queue = [root];

  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const direction of ["dependencies", "dependents"] as const) {
      const maximum = limits.get(branchKey(id, direction)) ?? 0;
      const neighbors = index[direction].get(id) ?? [];
      for (let j = 0; j < Math.min(maximum, neighbors.length); j++) {
        const { peer, edge } = neighbors[j];
        seenEdges.set(edge.id, edge);
        if (!seenNodes.has(peer)) {
          seenNodes.add(peer);
          queue.push(peer);
        }
      }
    }
  }

  return { nodeIds: queue, edges: [...seenEdges.values()] };
}

export function traceDependents<E extends ExplorerEdge>(index: ReturnType<typeof buildDependencyIndex<E>>, target: string) {
  const hops = new Map<string, number>([[target, 0]]);
  const towardTarget = new Map<string, string>();
  const queue = [target];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    for (const { peer } of index.dependents.get(current) ?? []) {
      if (hops.has(peer)) continue;
      hops.set(peer, hops.get(current)! + 1);
      towardTarget.set(peer, current);
      queue.push(peer);
    }
  }
  return { hops, towardTarget };
}

export function dependencyPath(towardTarget: ReadonlyMap<string, string>, from: string) {
  const path = [from];
  let next = towardTarget.get(from);
  while (next !== undefined) {
    path.push(next);
    next = towardTarget.get(next);
  }
  return path;
}
