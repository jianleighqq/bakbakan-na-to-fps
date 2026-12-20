import { EDGE_BIT_DROP_DOWN, EDGE_BIT_JUMP_UP, EDGE_BIT_WALK } from './navGrid.js';

const RECOMPUTE_INTERVAL = 0.25; // seconds
const TIME_BUDGET_MS = 2.0; // max ms per frame spent computing

/**
 * Min-Heap priority queue backed by flat typed arrays for zero GC overhead.
 */
function createMinHeap(capacity) {
  const nodes = new Int32Array(capacity);
  const priorities = new Float32Array(capacity);
  let size = 0;

  return {
    clear() {
      size = 0;
    },
    isEmpty() {
      return size === 0;
    },
    push(node, priority) {
      let i = size++;
      nodes[i] = node;
      priorities[i] = priority;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (priorities[parent] <= priorities[i]) break;
        const tn = nodes[parent];
        const tp = priorities[parent];
        nodes[parent] = nodes[i];
        priorities[parent] = priorities[i];
        nodes[i] = tn;
        priorities[i] = tp;
        i = parent;
      }
    },
    pop() {
      const top = nodes[0];
      size -= 1;
      if (size > 0) {
        nodes[0] = nodes[size];
        priorities[0] = priorities[size];
        let i = 0;
        while (true) {
          const left = i * 2 + 1;
          const right = left + 1;
          let smallest = i;
          if (left < size && priorities[left] < priorities[smallest]) smallest = left;
          if (right < size && priorities[right] < priorities[smallest]) smallest = right;
          if (smallest === i) break;
          const tn = nodes[i];
          const tp = priorities[i];
          nodes[i] = nodes[smallest];
          priorities[i] = priorities[smallest];
          nodes[smallest] = tn;
          priorities[smallest] = tp;
          i = smallest;
        }
      }
      return top;
    },
  };
}

/**
 * Convert an array of edge type names to a bitmask.
 */
export function edgeTypesToMask(allowedEdgeTypes = ['WALK', 'JUMP_UP', 'DROP_DOWN']) {
  let mask = 0;
  for (let i = 0; i < allowedEdgeTypes.length; i++) {
    const t = allowedEdgeTypes[i];
    if (t === 'WALK') mask |= EDGE_BIT_WALK;
    else if (t === 'JUMP_UP') mask |= EDGE_BIT_JUMP_UP;
    else if (t === 'DROP_DOWN') mask |= EDGE_BIT_DROP_DOWN;
  }
  return mask;
}

/**
 * Shared Weighted Flow Field
 *
 * Pre-builds reverse edges so outward Dijkstra from the player's node
 * respects directed JUMP_UP and DROP_DOWN transitions and per-type edge masks.
 */
export function createFlowField(navGrid, allowedEdgeMask = EDGE_BIT_WALK | EDGE_BIT_JUMP_UP | EDGE_BIT_DROP_DOWN) {
  const count = navGrid.nodeCount;

  // Build reverse adjacency list once so outward search follows valid enemy travel directions
  const reverseEdges = new Array(count);
  for (let i = 0; i < count; i++) reverseEdges[i] = [];
  for (let a = 0; a < count; a++) {
    const list = navGrid.getNeighbors(a);
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if ((e.bit & allowedEdgeMask) === 0) continue;
      reverseEdges[e.to].push({
        from: a,
        type: e.type,
        cost: e.cost,
      });
    }
  }

  // Double-buffered arrays: active* is served while work* computes
  let activeCost = new Float32Array(count).fill(Infinity);
  let activeNext = new Int32Array(count).fill(-1);
  let activeEdgeType = new Int8Array(count).fill(-1);

  let workCost = new Float32Array(count).fill(Infinity);
  let workNext = new Int32Array(count).fill(-1);
  let workEdgeType = new Int8Array(count).fill(-1);

  const heap = createMinHeap(Math.max(16, count * 4));

  let goalNode = -1;
  let pendingGoal = -1;
  let computing = false;
  let cooldown = 0;
  let lastComputeMs = 0;
  let currentPassMs = 0;

  function startComputation(targetNode) {
    if (targetNode < 0 || targetNode >= count) return;
    pendingGoal = targetNode;
    computing = true;
    currentPassMs = 0;

    workCost.fill(Infinity);
    workNext.fill(-1);
    workEdgeType.fill(-1);
    heap.clear();

    workCost[targetNode] = 0;
    workNext[targetNode] = targetNode;
    heap.push(targetNode, 0);
  }

  function stepComputation() {
    if (!computing) return;
    const t0 = performance.now();
    let iterations = 0;

    while (!heap.isEmpty()) {
      const u = heap.pop();
      const rev = reverseEdges[u];
      const baseCost = workCost[u];

      for (let i = 0; i < rev.length; i++) {
        const edge = rev[i];
        const v = edge.from;
        const nextCost = baseCost + edge.cost;
        if (nextCost < workCost[v]) {
          workCost[v] = nextCost;
          workNext[v] = u;
          workEdgeType[v] = edge.type;
          heap.push(v, nextCost);
        }
      }

      iterations += 1;
      if ((iterations & 63) === 0 && performance.now() - t0 >= TIME_BUDGET_MS) {
        currentPassMs += performance.now() - t0;
        return; // Yield until next frame
      }
    }

    currentPassMs += performance.now() - t0;
    lastComputeMs = currentPassMs;
    computing = false;
    goalNode = pendingGoal;

    // Swap work buffers into active buffers
    const tc = activeCost;
    const tn = activeNext;
    const te = activeEdgeType;
    activeCost = workCost;
    activeNext = workNext;
    activeEdgeType = workEdgeType;
    workCost = tc;
    workNext = tn;
    workEdgeType = te;
  }

  return {
    update(dt, playerPosition) {
      cooldown = Math.max(0, cooldown - dt);
      const playerNode = navGrid.getNearestNode(playerPosition);

      if (!computing && playerNode !== -1 && playerNode !== goalNode && cooldown <= 0) {
        cooldown = RECOMPUTE_INTERVAL;
        startComputation(playerNode);
      }

      if (computing) {
        stepComputation();
      }
    },

    getNextNode(nodeIdx) {
      if (nodeIdx < 0 || nodeIdx >= count) return -1;
      return activeNext[nodeIdx];
    },

    getNextEdgeType(nodeIdx) {
      if (nodeIdx < 0 || nodeIdx >= count) return -1;
      return activeEdgeType[nodeIdx];
    },

    getCost(nodeIdx) {
      if (nodeIdx < 0 || nodeIdx >= count) return Infinity;
      return activeCost[nodeIdx];
    },

    getGoalNode: () => goalNode,
    getLastComputeMs: () => lastComputeMs,
  };
}
