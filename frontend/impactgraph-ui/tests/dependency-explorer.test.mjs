import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  traceDependents, dependencyPath, buildDependencyIndex, branchKey, visibleNeighborhood, BRANCH_PAGE_SIZE,
} from '../src/lib/dependency-explorer.ts';

const e = (source, target) => ({ id: source + '>' + target, source, target });
const index = buildDependencyIndex(['A', 'B', 'C', 'D', 'E', 'X'], [
  e('A', 'B'), e('A', 'C'), e('B', 'D'), e('C', 'D'), e('D', 'A'), e('E', 'A'),
  e('A', 'B'), e('B', 'missing'),
]);
const limits = (...branches) => new Map(branches.map(([id, dir]) => [branchKey(id, dir), BRANCH_PAGE_SIZE]));

test('starts at one root and expands either direction without reversing arrows', () => {
  assert.deepEqual(visibleNeighborhood(index, 'A', new Map()), { nodeIds: ['A'], edges: [] });
  assert.deepEqual(visibleNeighborhood(index, null, new Map()), { nodeIds: [], edges: [] });

  const outgoing = visibleNeighborhood(index, 'A', limits(['A', 'dependencies']));
  assert.deepEqual(outgoing.nodeIds, ['A', 'B', 'C']);
  assert.deepEqual(outgoing.edges, [e('A', 'B'), e('A', 'C')]);

  const incoming = visibleNeighborhood(index, 'A', limits(['A', 'dependents']));
  assert.deepEqual(incoming.nodeIds, ['A', 'D', 'E']);
  assert.deepEqual(incoming.edges, [e('D', 'A'), e('E', 'A')]);
});

test('handles cycles and preserves shared nodes when one branch collapses', () => {
  const open = limits(['A','dependencies'], ['B','dependencies'], ['C','dependencies'], ['D','dependencies']);
  const full = visibleNeighborhood(index, 'A', open);
  assert.deepEqual(full.nodeIds, ['A', 'B', 'C', 'D']);
  assert.equal(full.edges.length, 5);

  open.delete(branchKey('B', 'dependencies'));
  assert.deepEqual(visibleNeighborhood(index, 'A', open).nodeIds, ['A', 'B', 'C', 'D']);
  assert.equal(visibleNeighborhood(index, 'A', open).edges.some(edge => edge.id === 'B>D'), false);
  open.delete(branchKey('C', 'dependencies'));
  assert.deepEqual(visibleNeighborhood(index, 'A', open).nodeIds, ['A', 'B', 'C']);
});

test('limits initial rendering and pages high-degree nodes independently', () => {
  const ids = Array.from({ length: 2500 }, (_, i) => 'J' + String(i).padStart(4, '0'));
  const large = buildDependencyIndex(['root', ...ids], ids.map(id => e('root', id)));
  const branch = limits(['root', 'dependencies']);
  assert.equal(visibleNeighborhood(large, 'root', new Map()).nodeIds.length, 1);
  assert.equal(visibleNeighborhood(large, 'root', branch).nodeIds.length, 13);
  branch.set(branchKey('root', 'dependencies'), 24);
  assert.equal(visibleNeighborhood(large, 'root', branch).nodeIds.length, 25);
});

test('traces shortest dependency paths through shared classes and cycles', () => {
  const { hops, towardTarget } = traceDependents(index, 'D');
  assert.equal(hops.get('B'), 1);
  assert.equal(hops.get('A'), 2);
  assert.equal(hops.get('D'), 0);
  assert.equal(hops.has('X'), false);
  assert.deepEqual(dependencyPath(towardTarget, 'E'), ['E','A','B','D']);
});
