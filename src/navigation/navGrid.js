import * as THREE from 'three';

export const CELL_SIZE = 1.25;
export const ENEMY_NAV_RADIUS = 0.45;
export const ENEMY_NAV_HEIGHT = 1.9;

export const STEP_TOLERANCE = 0.45;
export const MAX_JUMP_HEIGHT = 1.65;
export const MAX_JUMP_DISTANCE = 2.8;
export const MAX_DROP_HEIGHT = 6.0;

export const EDGE_WALK = 0;
export const EDGE_JUMP_UP = 1;
export const EDGE_DROP_DOWN = 2;

export const EDGE_BIT_WALK = 1;
export const EDGE_BIT_JUMP_UP = 2;
export const EDGE_BIT_DROP_DOWN = 4;

/**
 * Compute ramp surface height at (px, pz).
 */
function getRampSurfaceY(px, pz, ramp) {
  let t = 0;
  if (ramp.axis === 'x') {
    const span = ramp.maxX - ramp.minX;
    t = span > 0 ? (px - ramp.minX) / span : 0;
  } else {
    const span = ramp.maxZ - ramp.minZ;
    t = span > 0 ? (pz - ramp.minZ) / span : 0;
  }
  t = Math.max(0, Math.min(1, t));
  if (ramp.dir < 0) t = 1 - t;
  return ramp.baseY + t * (ramp.topY - ramp.baseY);
}

/**
 * Check if an enemy-sized cylinder at (x, y, z) intersects any solid box collider.
 */
function isCylinderBlocked(x, y, z, radius, height, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') continue;
    if (
      x + radius > col.minX &&
      x - radius < col.maxX &&
      z + radius > col.minZ &&
      z - radius < col.maxZ &&
      y + height > col.minY + 0.12 &&
      y + 0.12 < col.maxY
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Multi-Layer 3D Navigation Grid
 *
 * Samples the arena on a regular XZ grid, discovers all standable surfaces
 * (floor, crate/platform tops, and sloped ramps), filters out blocked spaces,
 * and builds weighted WALK, JUMP_UP, and DROP_DOWN edges.
 */
export function createNavGrid(arena) {
  const buildStart = performance.now();

  const half = arena.arenaHalfSize;
  const gridW = Math.floor((half * 2) / CELL_SIZE);
  const gridH = gridW;
  const colliders = arena.colliders;

  const tempX = [];
  const tempY = [];
  const tempZ = [];
  const tempGx = [];
  const tempGz = [];
  const cellNodes = new Array(gridW * gridH);

  // 1. Sample standable surfaces per XZ cell
  const candidateHeights = [];
  for (let gz = 0; gz < gridH; gz++) {
    const wz = -half + (gz + 0.5) * CELL_SIZE;
    for (let gx = 0; gx < gridW; gx++) {
      const wx = -half + (gx + 0.5) * CELL_SIZE;
      const cellIdx = gz * gridW + gx;
      const list = [];
      cellNodes[cellIdx] = list;

      candidateHeights.length = 0;
      candidateHeights.push(0);

      for (let c = 0; c < colliders.length; c++) {
        const col = colliders[c];
        if (col.type === 'ramp') {
          if (wx >= col.minX - 0.15 && wx <= col.maxX + 0.15 && wz >= col.minZ - 0.15 && wz <= col.maxZ + 0.15) {
            candidateHeights.push(getRampSurfaceY(wx, wz, col));
          }
          continue;
        }
        // Top of box colliders (allow slight margin so 0.8-wide cover walls still sample)
        if (wx >= col.minX - 0.1 && wx <= col.maxX + 0.1 && wz >= col.minZ - 0.1 && wz <= col.maxZ + 0.1) {
          if (col.maxY < 5.5) {
            candidateHeights.push(col.maxY);
          }
        }
      }

      // Deduplicate heights within 0.25 units
      candidateHeights.sort((a, b) => a - b);
      let lastH = -999;
      for (let h = 0; h < candidateHeights.length; h++) {
        const y = candidateHeights[h];
        if (y - lastH < 0.25) continue;
        lastH = y;

        if (!isCylinderBlocked(wx, y, wz, ENEMY_NAV_RADIUS, ENEMY_NAV_HEIGHT, colliders)) {
          const nodeIdx = tempX.length;
          tempX.push(wx);
          tempY.push(y);
          tempZ.push(wz);
          tempGx.push(gx);
          tempGz.push(gz);
          list.push(nodeIdx);
        }
      }
    }
  }

  const nodeCount = tempX.length;
  const nodeX = new Float32Array(tempX);
  const nodeY = new Float32Array(tempY);
  const nodeZ = new Float32Array(tempZ);
  const nodeGx = new Int16Array(tempGx);
  const nodeGz = new Int16Array(tempGz);

  // 2. Build edges (8 directions for WALK/DROP/step-jump + horizontal gap jumps)
  const neighbors = new Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    neighbors[i] = [];
  }

  const DIRS_8 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  function hasWalkableAtHeight(gx, gz, y) {
    if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) return false;
    const list = cellNodes[gz * gridW + gx];
    for (let i = 0; i < list.length; i++) {
      if (Math.abs(nodeY[list[i]] - y) <= STEP_TOLERANCE) return true;
    }
    return false;
  }

  const maxJumpCells = Math.ceil(MAX_JUMP_DISTANCE / CELL_SIZE);

  for (let a = 0; a < nodeCount; a++) {
    const gx = nodeGx[a];
    const gz = nodeGz[a];
    const ax = nodeX[a];
    const ay = nodeY[a];
    const az = nodeZ[a];
    const nList = neighbors[a];

    // 8-directional neighbor edges
    for (let d = 0; d < 8; d++) {
      const dx = DIRS_8[d][0];
      const dz = DIRS_8[d][1];
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;

      // Prevent diagonal corner cutting through blocked cells
      if (dx !== 0 && dz !== 0) {
        if (!hasWalkableAtHeight(gx + dx, gz, ay) || !hasWalkableAtHeight(gx, gz + dz, ay)) {
          continue;
        }
      }

      const targetList = cellNodes[nz * gridW + nx];
      for (let t = 0; t < targetList.length; t++) {
        const b = targetList[t];
        const dy = nodeY[b] - ay;
        const distXZ = Math.hypot(nodeX[b] - ax, nodeZ[b] - az);

        if (Math.abs(dy) <= STEP_TOLERANCE) {
          nList.push({
            to: b,
            type: EDGE_WALK,
            bit: EDGE_BIT_WALK,
            cost: distXZ + Math.abs(dy) * 0.4,
            dy,
          });
        } else if (dy > STEP_TOLERANCE && dy <= MAX_JUMP_HEIGHT) {
          nList.push({
            to: b,
            type: EDGE_JUMP_UP,
            bit: EDGE_BIT_JUMP_UP,
            cost: distXZ + 3.5 + dy * 2.5,
            dy,
          });
        } else if (dy < -STEP_TOLERANCE && -dy <= MAX_DROP_HEIGHT) {
          nList.push({
            to: b,
            type: EDGE_DROP_DOWN,
            bit: EDGE_BIT_DROP_DOWN,
            cost: distXZ + 1.5 + -dy * 1.3,
            dy,
          });
        }
      }
    }

    // Gap jumps up to MAX_JUMP_DISTANCE (2 cells away)
    for (let dz = -maxJumpCells; dz <= maxJumpCells; dz++) {
      for (let dx = -maxJumpCells; dx <= maxJumpCells; dx++) {
        if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue;
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;

        const targetList = cellNodes[nz * gridW + nx];
        for (let t = 0; t < targetList.length; t++) {
          const b = targetList[t];
          const distXZ = Math.hypot(nodeX[b] - ax, nodeZ[b] - az);
          if (distXZ > MAX_JUMP_DISTANCE) continue;

          const dy = nodeY[b] - ay;
          if (dy < -0.5 || dy > MAX_JUMP_HEIGHT) continue;

          // Check mid-air headroom at midpoint
          const midX = (ax + nodeX[b]) * 0.5;
          const midZ = (az + nodeZ[b]) * 0.5;
          const midY = Math.max(ay, nodeY[b]) + 0.3;
          if (isCylinderBlocked(midX, midY, midZ, ENEMY_NAV_RADIUS * 0.8, 1.2, colliders)) {
            continue;
          }

          nList.push({
            to: b,
            type: EDGE_JUMP_UP,
            bit: EDGE_BIT_JUMP_UP,
            cost: distXZ + 4.2 + Math.max(0, dy) * 2.5,
            dy,
          });
        }
      }
    }
  }

  const buildTimeMs = performance.now() - buildStart;

  function worldToGrid(wx, wz) {
    const gx = Math.max(0, Math.min(gridW - 1, Math.floor((wx + half) / CELL_SIZE)));
    const gz = Math.max(0, Math.min(gridH - 1, Math.floor((wz + half) / CELL_SIZE)));
    return [gx, gz];
  }

  function getNodeAt(position) {
    const [gx, gz] = worldToGrid(position.x, position.z);
    const list = cellNodes[gz * gridW + gx];
    if (!list || list.length === 0) return -1;

    let best = -1;
    let bestDy = Infinity;
    for (let i = 0; i < list.length; i++) {
      const idx = list[i];
      const dy = Math.abs(nodeY[idx] - position.y);
      if (dy < bestDy) {
        bestDy = dy;
        best = idx;
      }
    }
    return best;
  }

  function getNearestNode(position) {
    const direct = getNodeAt(position);
    if (direct !== -1 && Math.abs(nodeY[direct] - position.y) < 1.2) {
      return direct;
    }

    const [cx, cz] = worldToGrid(position.x, position.z);
    let best = -1;
    let bestDistSq = Infinity;

    for (let r = 0; r <= 4; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = cx + dx;
          const gz = cz + dz;
          if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) continue;

          const list = cellNodes[gz * gridW + gx];
          for (let i = 0; i < list.length; i++) {
            const idx = list[i];
            const ddx = nodeX[idx] - position.x;
            const ddy = (nodeY[idx] - position.y) * 1.5;
            const ddz = nodeZ[idx] - position.z;
            const dSq = ddx * ddx + ddy * ddy + ddz * ddz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              best = idx;
            }
          }
        }
      }
      if (best !== -1 && r >= 1) break;
    }
    return best;
  }

  return {
    nodeCount,
    nodeX,
    nodeY,
    nodeZ,
    buildTimeMs,
    getNodeAt,
    getNearestNode,
    getNeighbors: (nodeIdx) => neighbors[nodeIdx] || [],

    /**
     * Build instanced node & LineSegments edge debug visuals.
     */
    createDebugVisuals(scene) {
      const group = new THREE.Group();

      // 1. Instanced nodes colored by height
      const nodeGeo = new THREE.BoxGeometry(0.24, 0.08, 0.24);
      const nodeMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const instMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, nodeCount);
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();

      for (let i = 0; i < nodeCount; i++) {
        dummy.position.set(nodeX[i], nodeY[i] + 0.06, nodeZ[i]);
        dummy.updateMatrix();
        instMesh.setMatrixAt(i, dummy.matrix);

        if (nodeY[i] < 0.1) col.set('#0ea5e9');
        else if (nodeY[i] < 1.5) col.set('#22c55e');
        else col.set('#facc15');
        instMesh.setColorAt(i, col);
      }
      instMesh.instanceMatrix.needsUpdate = true;
      if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
      group.add(instMesh);

      // 2. Edge LineSegments colored by edge type
      const linePositions = [];
      const lineColors = [];
      const walkCol = new THREE.Color('#38bdf8');
      const jumpCol = new THREE.Color('#f59e0b');
      const dropCol = new THREE.Color('#a855f7');

      for (let a = 0; a < nodeCount; a++) {
        const list = neighbors[a];
        for (let k = 0; k < list.length; k++) {
          const e = list[k];
          const b = e.to;
          if (e.type === EDGE_WALK && b < a) continue; // draw undirected walk once

          linePositions.push(nodeX[a], nodeY[a] + 0.12, nodeZ[a]);
          linePositions.push(nodeX[b], nodeY[b] + 0.12, nodeZ[b]);

          const c = e.type === EDGE_JUMP_UP ? jumpCol : e.type === EDGE_DROP_DOWN ? dropCol : walkCol;
          lineColors.push(c.r, c.g, c.b, c.r, c.g, c.b);
        }
      }

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.45,
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      group.add(lines);

      scene.add(group);

      return {
        group,
        dispose() {
          scene.remove(group);
          nodeGeo.dispose();
          nodeMat.dispose();
          lineGeo.dispose();
          lineMat.dispose();
        },
      };
    },
  };
}
