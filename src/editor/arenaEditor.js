import * as THREE from 'three';
import { createArena } from '../arena.js';
import { createNavGrid } from '../navigation/navGrid.js';
import {
  getDefaultLevel,
  getSelectedLevel,
  saveCustomLevel,
  setSelectedLevelId,
} from '../levels/index.js';
import {
  GRID_SNAP,
  MATERIAL_PRESETS,
  MAX_POINT_LIGHTS,
  validateAndNormalizeLevel,
} from '../levels/levelSchema.js';

const DRAFT_STORAGE_KEY = 'bakbakan_editor_draft_v1';
const MAX_UNDO_HISTORY = 60;
const PLAYER_JUMP_APEX = 1.4;
const CROUCH_MIN_GAP = 1.1;

const SWATCH_COLORS = [
  '#1e293b',
  '#131d33',
  '#162238',
  '#292524',
  '#38bdf8',
  '#f59e0b',
  '#a855f7',
  '#ef4444',
  '#22c55e',
];

const PALETTE_ITEMS = [
  { id: 'select', label: 'Select' },
  { id: 'crate', label: 'Crate' },
  { id: 'wall', label: 'Wall' },
  { id: 'pillar', label: 'Pillar' },
  { id: 'low-wall', label: 'Low Wall' },
  { id: 'platform', label: 'Platform' },
  { id: 'ramp', label: 'Ramp' },
  { id: 'stairs', label: 'Stairs' },
  { id: 'light', label: 'Point Light' },
  { id: 'decoration', label: 'Holo Ring' },
  { id: 'player-spawn', label: 'Player Spawn' },
  { id: 'enemy-spawn', label: 'Enemy Spawn' },
];

function loadDraftOrSelected() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      return validateAndNormalizeLevel(JSON.parse(raw), getDefaultLevel());
    }
  } catch {
    // ignore corrupted draft
  }
  return structuredClone(getSelectedLevel());
}

function saveDraft(layout) {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage quota
  }
}

export function createArenaEditor({ renderer, onExit, onTestPlay, onSavedCustom }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    70,
    window.innerWidth / window.innerHeight,
    0.1,
    250
  );

  let layout = loadDraftOrSelected();
  let arena = null;
  let navGrid = null;
  let gridHelper = null;
  let unreachableGroup = new THREE.Group();
  let markersGroup = new THREE.Group();
  scene.add(unreachableGroup);
  scene.add(markersGroup);

  const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x22d3ee);
  selectionBox.visible = false;
  scene.add(selectionBox);

  let activeTool = 'select';
  let snapEnabled = true;
  let topDown = false;
  let selectedRef = null; // { kind: 'piece'|'playerSpawn'|'enemySpawn', index }

  const undoStack = [];
  const redoStack = [];

  // Camera state
  const camPos = new THREE.Vector3(0, 18, 28);
  let camYaw = 0;
  let camPitch = -0.55;
  let rightMouseDown = false;
  let prevMouseX = 0;
  let prevMouseY = 0;
  const keys = new Set();

  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _hitPoint = new THREE.Vector3();

  // Build UI overlay
  const overlay = document.createElement('div');
  overlay.className = 'arena-editor-overlay';
  overlay.innerHTML = `
    <div class="arena-editor-topbar">
      <div class="arena-editor-title">
        <span>ARENA EDITOR</span>
        <input id="ae-level-name" class="arena-editor-name-input" type="text" maxlength="40" value="${layout.name}" />
      </div>
      <div class="arena-editor-actions">
        <button type="button" id="ae-snap-btn" class="ae-btn active">SNAP: 0.5 (G)</button>
        <button type="button" id="ae-top-btn" class="ae-btn">TOP-DOWN (T)</button>
        <button type="button" id="ae-undo-btn" class="ae-btn">UNDO</button>
        <button type="button" id="ae-redo-btn" class="ae-btn">REDO</button>
        <button type="button" id="ae-test-btn" class="ae-btn primary">TEST (P)</button>
        <button type="button" id="ae-save-custom-btn" class="ae-btn primary">SAVE CUSTOM</button>
        <button type="button" id="ae-export-btn" class="ae-btn">EXPORT JSON</button>
        <button type="button" id="ae-import-btn" class="ae-btn">LOAD JSON</button>
        <button type="button" id="ae-reset-btn" class="ae-btn danger">RESET</button>
        <button type="button" id="ae-exit-btn" class="ae-btn danger">EXIT (F5)</button>
        <input id="ae-file-input" type="file" accept=".json" style="display:none" />
      </div>
    </div>

    <div class="arena-editor-left">
      <div class="ae-section-title">PALETTE</div>
      <div id="ae-palette" class="ae-palette-grid"></div>
      <div class="ae-section-title">ARENA SIZE</div>
      <div class="ae-prop-row">
        <span id="ae-size-label">${layout.arenaSize} x ${layout.arenaSize}</span>
        <div>
          <button type="button" id="ae-size-dec" class="ae-btn">-4</button>
          <button type="button" id="ae-size-inc" class="ae-btn">+4</button>
        </div>
      </div>
      <div class="ae-section-title">VALIDATION</div>
      <div id="ae-warnings" class="ae-warnings"></div>
    </div>

    <div class="arena-editor-right">
      <div class="ae-section-title">INSPECTOR</div>
      <div id="ae-inspector" class="ae-warnings">
        <div style="color:#94a3b8;">Click a piece to select, or pick a tool to place.</div>
      </div>
    </div>

    <div class="arena-editor-footer">
      RMB+Drag: Look | WASD/QE: Fly | Arrows: Move | R: Rotate 90° | M: Mirror | Ctrl+D: Dup | Del: Delete | Ctrl+Z/Y: Undo/Redo
    </div>
  `;
  document.body.appendChild(overlay);

  const nameInput = overlay.querySelector('#ae-level-name');
  const snapBtn = overlay.querySelector('#ae-snap-btn');
  const topBtn = overlay.querySelector('#ae-top-btn');
  const undoBtn = overlay.querySelector('#ae-undo-btn');
  const redoBtn = overlay.querySelector('#ae-redo-btn');
  const testBtn = overlay.querySelector('#ae-test-btn');
  const saveCustomBtn = overlay.querySelector('#ae-save-custom-btn');
  const exportBtn = overlay.querySelector('#ae-export-btn');
  const importBtn = overlay.querySelector('#ae-import-btn');
  const resetBtn = overlay.querySelector('#ae-reset-btn');
  const exitBtn = overlay.querySelector('#ae-exit-btn');
  const fileInput = overlay.querySelector('#ae-file-input');
  const paletteEl = overlay.querySelector('#ae-palette');
  const sizeLabelEl = overlay.querySelector('#ae-size-label');
  const warningsEl = overlay.querySelector('#ae-warnings');
  const inspectorEl = overlay.querySelector('#ae-inspector');

  function snapVal(v) {
    return snapEnabled ? Math.round(v / GRID_SNAP) * GRID_SNAP : Math.round(v * 100) / 100;
  }

  function pushUndo() {
    undoStack.push(JSON.stringify(layout));
    if (undoStack.length > MAX_UNDO_HISTORY) undoStack.shift();
    redoStack.length = 0;
  }

  function applyLayoutSnapshot(jsonStr) {
    layout = validateAndNormalizeLevel(JSON.parse(jsonStr), getDefaultLevel());
    nameInput.value = layout.name;
    selectedRef = null;
    rebuildPreview();
  }

  function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(JSON.stringify(layout));
    applyLayoutSnapshot(undoStack.pop());
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(JSON.stringify(layout));
    applyLayoutSnapshot(redoStack.pop());
  }

  function clearGroup(grp) {
    while (grp.children.length > 0) {
      const ch = grp.children[0];
      grp.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  }

  function rebuildMarkers() {
    clearGroup(markersGroup);
    const pGeo = new THREE.CylinderGeometry(0.4, 0.4, 1.8, 12);
    const pMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, wireframe: true });
    for (const sp of layout.playerSpawns) {
      const m = new THREE.Mesh(pGeo.clone(), pMat.clone());
      m.position.set(sp.position[0], (sp.position[1] || 0) + 0.9, sp.position[2]);
      markersGroup.add(m);
    }
    pGeo.dispose();
    pMat.dispose();

    const eGeo = new THREE.ConeGeometry(0.45, 1.4, 8);
    const eMat = new THREE.MeshBasicMaterial({ color: 0xf97316, wireframe: true });
    for (const ep of layout.enemySpawns) {
      const m = new THREE.Mesh(eGeo.clone(), eMat.clone());
      m.position.set(ep.position[0], (ep.position[1] || 0) + 0.7, ep.position[2]);
      markersGroup.add(m);
    }
    eGeo.dispose();
    eMat.dispose();
  }

  function runValidationAndNav() {
    const warnings = [];
    clearGroup(unreachableGroup);

    if (navGrid) navGrid.dispose();
    navGrid = createNavGrid(arena);

    const lightCount = layout.pieces.filter((p) => p.type === 'light').length;
    if (lightCount >= MAX_POINT_LIGHTS) {
      warnings.push(`Point light limit reached (${lightCount}/${MAX_POINT_LIGHTS}).`);
    }

    for (let i = 0; i < layout.pieces.length; i++) {
      const p = layout.pieces[i];
      if (p.type === 'box') {
        const h = p.size[1];
        const y = p.position[1];
        if ((p.role === 'crate' || p.role === 'low-wall') && h > PLAYER_JUMP_APEX && h <= 2.2) {
          warnings.push(`Piece #${i + 1} (${p.role}) height ${h.toFixed(1)} > jump apex (${PLAYER_JUMP_APEX}).`);
        }
        if (y > 0.05 && y < CROUCH_MIN_GAP) {
          warnings.push(`Piece #${i + 1} gap under box (${y.toFixed(1)}) < crouch (${CROUCH_MIN_GAP}).`);
        }
      }
    }

    const checkSpawnInside = (pos, label) => {
      for (const c of arena.colliders) {
        if (c.type !== 'box') continue;
        if (
          pos[0] >= c.minX - 0.3 &&
          pos[0] <= c.maxX + 0.3 &&
          pos[2] >= c.minZ - 0.3 &&
          pos[2] <= c.maxZ + 0.3 &&
          (pos[1] || 0) >= c.minY &&
          (pos[1] || 0) < c.maxY - 0.1
        ) {
          warnings.push(`${label} is inside an obstacle.`);
          break;
        }
      }
    };

    layout.playerSpawns.forEach((sp, idx) => checkSpawnInside(sp.position, `Player spawn #${idx + 1}`));
    layout.enemySpawns.forEach((ep, idx) => checkSpawnInside(ep.position, `Enemy spawn #${idx + 1}`));

    // BFS reachability from player spawn
    const startNode = navGrid.getNearestNode(arena.spawnPoint);
    if (startNode !== -1 && navGrid.nodeCount > 0) {
      const visited = new Uint8Array(navGrid.nodeCount);
      const queue = [startNode];
      visited[startNode] = 1;
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        const startEdge = navGrid.adjOffset[cur];
        const endEdge = navGrid.adjOffset[cur + 1];
        for (let e = startEdge; e < endEdge; e++) {
          const nb = navGrid.adjTo[e];
          if (!visited[nb]) {
            visited[nb] = 1;
            queue.push(nb);
          }
        }
      }
      let unreachCount = 0;
      const uGeo = new THREE.BoxGeometry(0.45, 0.12, 0.45);
      const uMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      for (let n = 0; n < navGrid.nodeCount; n++) {
        if (!visited[n]) {
          unreachCount++;
          if (unreachCount <= 120) {
            const m = new THREE.Mesh(uGeo, uMat);
            m.position.set(navGrid.nodeX[n], navGrid.nodeY[n] + 0.08, navGrid.nodeZ[n]);
            unreachableGroup.add(m);
          }
        }
      }
      if (unreachCount > 0) {
        warnings.push(`${unreachCount} nav nodes unreachable from player spawn.`);
      }
    }

    if (warnings.length === 0) {
      warningsEl.innerHTML = `<div class="ae-warn-ok">Layout valid (${navGrid.nodeCount} nav nodes).</div>`;
    } else {
      warningsEl.innerHTML = warnings
        .slice(0, 6)
        .map((w) => `<div class="ae-warn-item">${w}</div>`)
        .join('');
    }
  }

  function updateSelectionBox() {
    selectionBox.visible = false;
    if (!selectedRef || selectedRef.kind !== 'piece' || !arena) return;
    const p = layout.pieces[selectedRef.index];
    if (!p) return;
    // Approximate box for selection highlight
    const pos = p.position || [0, 0, 0];
    let sx = 1.2, sy = 1.2, sz = 1.2;
    if (p.type === 'box') {
      const rot = p.rotationY || 0;
      const swap = rot === 90 || rot === 270;
      sx = swap ? p.size[2] : p.size[0];
      sy = p.size[1];
      sz = swap ? p.size[0] : p.size[2];
    } else if (p.type === 'ramp' || p.type === 'stairs') {
      const axis = p.direction === 'z+' || p.direction === 'z-' ? 'z' : 'x';
      sx = axis === 'x' ? p.length : p.width;
      sy = p.height;
      sz = axis === 'z' ? p.length : p.width;
    }
    const dummy = new THREE.Object3D();
    dummy.position.set(pos[0], pos[1] + (p.type === 'light' ? 0 : sy / 2), pos[2]);
    dummy.scale.set(sx + 0.1, sy + 0.1, sz + 0.1);
    dummy.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromCenterAndSize(
      dummy.position,
      new THREE.Vector3(sx + 0.12, Math.max(0.4, sy + 0.12), sz + 0.12)
    );
    selectionBox.box = box;
    selectionBox.setFromObject(
      new THREE.Mesh(new THREE.BoxGeometry(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z))
    );
    selectionBox.position.copy(dummy.position);
    selectionBox.visible = true;
  }

  function renderInspector() {
    if (!selectedRef) {
      inspectorEl.innerHTML = `<div style="color:#94a3b8;">Click a piece to select, or pick a tool to place.</div>`;
      return;
    }
    if (selectedRef.kind === 'playerSpawn') {
      const sp = layout.playerSpawns[selectedRef.index];
      inspectorEl.innerHTML = `
        <div><strong>Player Spawn #${selectedRef.index + 1}</strong></div>
        <div class="ae-prop-row"><span>Pos:</span><span>${sp.position.map((v) => v.toFixed(1)).join(', ')}</span></div>
        <div class="ae-prop-row"><span>Yaw (R):</span><span>${Math.round(THREE.MathUtils.radToDeg(sp.yaw))}°</span></div>
      `;
      return;
    }
    if (selectedRef.kind === 'enemySpawn') {
      const ep = layout.enemySpawns[selectedRef.index];
      inspectorEl.innerHTML = `
        <div><strong>Enemy Spawn #${selectedRef.index + 1}</strong></div>
        <div class="ae-prop-row"><span>Pos:</span><span>${ep.position.map((v) => v.toFixed(1)).join(', ')}</span></div>
        <button type="button" id="ae-del-sel" class="ae-btn danger">DELETE</button>
      `;
      inspectorEl.querySelector('#ae-del-sel')?.addEventListener('click', deleteSelected);
      return;
    }

    const p = layout.pieces[selectedRef.index];
    if (!p) return;

    let html = `<div><strong>${p.type.toUpperCase()} #${selectedRef.index + 1}</strong></div>`;
    html += `<div class="ae-prop-row"><span>Pos:</span><span>${p.position.map((v) => v.toFixed(1)).join(', ')}</span></div>`;

    if (p.type === 'box') {
      html += `
        <div class="ae-prop-row"><span>Width:</span><span>${p.size[0].toFixed(1)}</span>
          <div><button class="ae-btn" data-resize="0,-0.5">-</button><button class="ae-btn" data-resize="0,0.5">+</button></div>
        </div>
        <div class="ae-prop-row"><span>Height:</span><span>${p.size[1].toFixed(1)}</span>
          <div><button class="ae-btn" data-resize="1,-0.5">-</button><button class="ae-btn" data-resize="1,0.5">+</button></div>
        </div>
        <div class="ae-prop-row"><span>Depth:</span><span>${p.size[2].toFixed(1)}</span>
          <div><button class="ae-btn" data-resize="2,-0.5">-</button><button class="ae-btn" data-resize="2,0.5">+</button></div>
        </div>
        <div class="ae-prop-row"><span>Preset:</span>
          <select id="ae-preset-sel" class="terminal-level-select">
            ${MATERIAL_PRESETS.map((m) => `<option value="${m}" ${p.materialPreset === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
      `;
    } else if (p.type === 'ramp' || p.type === 'stairs') {
      html += `
        <div class="ae-prop-row"><span>Dir:</span><span>${p.direction}</span>
          <button type="button" id="ae-rot-btn" class="ae-btn">ROT (R)</button>
        </div>
        <div class="ae-prop-row"><span>Height:</span><span>${p.height.toFixed(1)}</span>
          <div><button class="ae-btn" data-ramp="height,-0.5">-</button><button class="ae-btn" data-ramp="height,0.5">+</button></div>
        </div>
      `;
    }

    html += `<div class="ae-section-title">COLOR</div><div class="ae-swatches">
      ${SWATCH_COLORS.map((c) => `<button type="button" class="ae-swatch" data-color="${c}" style="background:${c}"></button>`).join('')}
    </div>`;

    html += `
      <div class="ae-prop-row" style="margin-top:6px;">
        <button type="button" id="ae-dup-sel" class="ae-btn">DUP</button>
        <button type="button" id="ae-mir-sel" class="ae-btn">MIRROR</button>
        <button type="button" id="ae-del-sel" class="ae-btn danger">DEL</button>
      </div>
    `;
    inspectorEl.innerHTML = html;

    inspectorEl.querySelectorAll('[data-resize]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [axis, delta] = btn.dataset.resize.split(',').map(Number);
        pushUndo();
        p.size[axis] = Math.max(0.5, p.size[axis] + delta);
        rebuildPreview();
      });
    });

    inspectorEl.querySelectorAll('[data-ramp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [prop, delta] = btn.dataset.ramp.split(',');
        pushUndo();
        p[prop] = Math.max(0.5, p[prop] + Number(delta));
        rebuildPreview();
      });
    });

    inspectorEl.querySelector('#ae-preset-sel')?.addEventListener('change', (e) => {
      pushUndo();
      p.materialPreset = e.target.value;
      rebuildPreview();
    });

    inspectorEl.querySelector('#ae-rot-btn')?.addEventListener('click', rotateSelected);
    inspectorEl.querySelectorAll('[data-color]').forEach((sw) => {
      sw.addEventListener('click', () => {
        pushUndo();
        p.color = sw.dataset.color;
        rebuildPreview();
      });
    });

    inspectorEl.querySelector('#ae-dup-sel')?.addEventListener('click', duplicateSelected);
    inspectorEl.querySelector('#ae-mir-sel')?.addEventListener('click', mirrorSelected);
    inspectorEl.querySelector('#ae-del-sel')?.addEventListener('click', deleteSelected);
  }

  function rebuildPreview() {
    if (arena) arena.dispose();
    if (gridHelper) {
      scene.remove(gridHelper);
      gridHelper.geometry.dispose();
      gridHelper.material.dispose();
    }
    arena = createArena(scene, layout);
    layout = arena.layout;
    sizeLabelEl.textContent = `${layout.arenaSize} x ${layout.arenaSize}`;

    gridHelper = new THREE.GridHelper(layout.arenaSize, layout.arenaSize, 0x22d3ee, 0x1e293b);
    gridHelper.position.y = 0.02;
    scene.add(gridHelper);

    rebuildMarkers();
    runValidationAndNav();
    updateSelectionBox();
    renderInspector();
    saveDraft(layout);
  }

  function renderPalette() {
    paletteEl.innerHTML = '';
    for (const item of PALETTE_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ae-btn${activeTool === item.id ? ' active' : ''}`;
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        activeTool = item.id;
        renderPalette();
      });
      paletteEl.appendChild(btn);
    }
  }

  function rotateSelected() {
    if (!selectedRef) return;
    if (selectedRef.kind === 'playerSpawn') {
      pushUndo();
      layout.playerSpawns[selectedRef.index].yaw += Math.PI / 2;
      rebuildPreview();
      return;
    }
    if (selectedRef.kind !== 'piece') return;
    const p = layout.pieces[selectedRef.index];
    pushUndo();
    if (p.type === 'box' || p.type === 'decoration') {
      p.rotationY = ((p.rotationY || 0) + 90) % 360;
    } else if (p.type === 'ramp' || p.type === 'stairs') {
      const dirs = ['x+', 'z+', 'x-', 'z-'];
      p.direction = dirs[(dirs.indexOf(p.direction) + 1) % 4];
    }
    rebuildPreview();
  }

  function duplicateSelected() {
    if (!selectedRef || selectedRef.kind !== 'piece') return;
    pushUndo();
    const copy = structuredClone(layout.pieces[selectedRef.index]);
    copy.position[0] += 2;
    copy.position[2] += 2;
    layout.pieces.push(copy);
    selectedRef = { kind: 'piece', index: layout.pieces.length - 1 };
    rebuildPreview();
  }

  function mirrorSelected() {
    if (!selectedRef || selectedRef.kind !== 'piece') return;
    pushUndo();
    const copy = structuredClone(layout.pieces[selectedRef.index]);
    copy.position[0] = -copy.position[0];
    if (copy.direction === 'x+') copy.direction = 'x-';
    else if (copy.direction === 'x-') copy.direction = 'x+';
    layout.pieces.push(copy);
    selectedRef = { kind: 'piece', index: layout.pieces.length - 1 };
    rebuildPreview();
  }

  function deleteSelected() {
    if (!selectedRef) return;
    if (selectedRef.kind === 'piece') {
      pushUndo();
      layout.pieces.splice(selectedRef.index, 1);
      selectedRef = null;
      rebuildPreview();
    } else if (selectedRef.kind === 'enemySpawn') {
      pushUndo();
      layout.enemySpawns.splice(selectedRef.index, 1);
      selectedRef = null;
      rebuildPreview();
    }
  }

  function placeAt(x, z) {
    const px = snapVal(x);
    const pz = snapVal(z);
    pushUndo();
    if (activeTool === 'player-spawn') {
      layout.playerSpawns[0] = { position: [px, 0, pz], yaw: 0 };
      selectedRef = { kind: 'playerSpawn', index: 0 };
    } else if (activeTool === 'enemy-spawn') {
      layout.enemySpawns.push({ position: [px, 0, pz], weight: 1 });
      selectedRef = { kind: 'enemySpawn', index: layout.enemySpawns.length - 1 };
    } else if (activeTool === 'light') {
      layout.pieces.push({
        type: 'light',
        position: [px, 4.5, pz],
        color: '#38bdf8',
        intensity: 14,
        range: 22,
        effect: 'pulse',
      });
      selectedRef = { kind: 'piece', index: layout.pieces.length - 1 };
    } else if (activeTool === 'decoration') {
      layout.pieces.push({
        type: 'decoration',
        kind: 'ring',
        position: [px, 3, pz],
        scale: 1,
        color: '#38bdf8',
        animated: true,
      });
      selectedRef = { kind: 'piece', index: layout.pieces.length - 1 };
    } else if (activeTool === 'ramp' || activeTool === 'stairs') {
      layout.pieces.push({
        type: activeTool,
        position: [px, 0, pz],
        width: 4,
        length: 6,
        height: 2,
        steps: activeTool === 'stairs' ? 8 : undefined,
        direction: 'x+',
        materialPreset: 'metal',
      });
      selectedRef = { kind: 'piece', index: layout.pieces.length - 1 };
    } else {
      const defaults = {
        crate: [2, 1.2, 2],
        wall: [8, 4, 1],
        pillar: [2.2, 6, 2.2],
        'low-wall': [5, 1.1, 0.8],
        platform: [6, 2, 6],
      };
      layout.pieces.push({
        type: 'box',
        role: activeTool,
        position: [px, 0, pz],
        size: defaults[activeTool] || [2, 1.2, 2],
        rotationY: 0,
        materialPreset: activeTool === 'crate' ? 'crate' : 'metal',
      });
      selectedRef = { kind: 'piece', index: layout.pieces.length - 1 };
    }
    rebuildPreview();
  }

  function selectAt(clientX, clientY) {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);

    if (activeTool !== 'select') {
      if (raycaster.ray.intersectPlane(floorPlane, _hitPoint)) {
        placeAt(_hitPoint.x, _hitPoint.z);
      }
      return;
    }

    // Select closest piece bounding box
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < layout.pieces.length; i++) {
      const p = layout.pieces[i];
      const pos = p.position || [0, 0, 0];
      const box = new THREE.Box3();
      if (p.type === 'box') {
        const swap = p.rotationY === 90 || p.rotationY === 270;
        const w = swap ? p.size[2] : p.size[0];
        const d = swap ? p.size[0] : p.size[2];
        box.min.set(pos[0] - w / 2, pos[1], pos[2] - d / 2);
        box.max.set(pos[0] + w / 2, pos[1] + p.size[1], pos[2] + d / 2);
      } else {
        box.min.set(pos[0] - 1.5, pos[1], pos[2] - 1.5);
        box.max.set(pos[0] + 1.5, pos[1] + 2, pos[2] + 1.5);
      }
      const hit = raycaster.ray.intersectBox(box, _hitPoint);
      if (hit) {
        const d = camera.position.distanceTo(hit);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }
    selectedRef = bestIdx >= 0 ? { kind: 'piece', index: bestIdx } : null;
    updateSelectionBox();
    renderInspector();
  }

  // Event listeners
  function onMouseDown(e) {
    if (e.target.closest('.arena-editor-overlay > div')) return;
    if (e.button === 2) {
      rightMouseDown = true;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
    } else if (e.button === 0) {
      selectAt(e.clientX, e.clientY);
    }
  }

  function onMouseMove(e) {
    if (!rightMouseDown || topDown) return;
    const dx = e.clientX - prevMouseX;
    const dy = e.clientY - prevMouseY;
    prevMouseX = e.clientX;
    prevMouseY = e.clientY;
    camYaw -= dx * 0.004;
    camPitch = Math.max(-1.45, Math.min(1.45, camPitch - dy * 0.004));
  }

  function onMouseUp(e) {
    if (e.button === 2) rightMouseDown = false;
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onKeyDown(e) {
    if (document.activeElement === nameInput) return;
    keys.add(e.code);

    if (e.ctrlKey && e.code === 'KeyZ') {
      e.preventDefault();
      undo();
      return;
    }
    if (e.ctrlKey && e.code === 'KeyY') {
      e.preventDefault();
      redo();
      return;
    }
    if (e.ctrlKey && e.code === 'KeyD') {
      e.preventDefault();
      duplicateSelected();
      return;
    }

    if (e.code === 'KeyG') {
      snapEnabled = !snapEnabled;
      snapBtn.textContent = snapEnabled ? 'SNAP: 0.5 (G)' : 'SNAP: FREE (G)';
      snapBtn.classList.toggle('active', snapEnabled);
    } else if (e.code === 'KeyT') {
      topDown = !topDown;
      topBtn.classList.toggle('active', topDown);
    } else if (e.code === 'KeyR') {
      rotateSelected();
    } else if (e.code === 'KeyM') {
      mirrorSelected();
    } else if (e.code === 'Delete' || e.code === 'Backspace') {
      deleteSelected();
    } else if (e.code === 'KeyP') {
      onTestPlay(structuredClone(layout));
    } else if (e.code === 'F5' || e.code === 'Escape') {
      e.preventDefault();
      onExit();
    } else if (selectedRef && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
      const step = snapEnabled ? GRID_SNAP : 0.25;
      const pos =
        selectedRef.kind === 'piece'
          ? layout.pieces[selectedRef.index]?.position
          : selectedRef.kind === 'playerSpawn'
            ? layout.playerSpawns[selectedRef.index]?.position
            : layout.enemySpawns[selectedRef.index]?.position;
      if (!pos) return;
      pushUndo();
      if (e.shiftKey && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
        pos[1] = Math.max(0, pos[1] + (e.code === 'ArrowUp' ? step : -step));
      } else {
        if (e.code === 'ArrowLeft') pos[0] -= step;
        if (e.code === 'ArrowRight') pos[0] += step;
        if (e.code === 'ArrowUp') pos[2] -= step;
        if (e.code === 'ArrowDown') pos[2] += step;
      }
      rebuildPreview();
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  nameInput.addEventListener('change', () => {
    pushUndo();
    layout.name = nameInput.value.trim() || 'Custom Arena';
    saveDraft(layout);
  });

  overlay.querySelector('#ae-size-dec').addEventListener('click', () => {
    pushUndo();
    layout.arenaSize = Math.max(24, layout.arenaSize - 4);
    rebuildPreview();
  });
  overlay.querySelector('#ae-size-inc').addEventListener('click', () => {
    pushUndo();
    layout.arenaSize = Math.min(100, layout.arenaSize + 4);
    rebuildPreview();
  });

  snapBtn.addEventListener('click', () => {
    snapEnabled = !snapEnabled;
    snapBtn.textContent = snapEnabled ? 'SNAP: 0.5 (G)' : 'SNAP: FREE (G)';
    snapBtn.classList.toggle('active', snapEnabled);
  });
  topBtn.addEventListener('click', () => {
    topDown = !topDown;
    topBtn.classList.toggle('active', topDown);
  });
  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);
  testBtn.addEventListener('click', () => onTestPlay(structuredClone(layout)));
  exitBtn.addEventListener('click', onExit);

  saveCustomBtn.addEventListener('click', () => {
    const saved = saveCustomLevel(layout);
    setSelectedLevelId(saved.id);
    if (onSavedCustom) onSavedCustom(saved);
    saveCustomBtn.textContent = 'SAVED!';
    setTimeout(() => {
      saveCustomBtn.textContent = 'SAVE CUSTOM';
    }, 1200);
  });

  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${layout.id || 'custom-arena'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  importBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      pushUndo();
      layout = validateAndNormalizeLevel(JSON.parse(text), getDefaultLevel());
      nameInput.value = layout.name;
      selectedRef = null;
      rebuildPreview();
    } catch (err) {
      console.warn('[ArenaEditor] Invalid JSON file:', err);
    }
    fileInput.value = '';
  });

  resetBtn.addEventListener('click', () => {
    pushUndo();
    layout = structuredClone(getDefaultLevel());
    nameInput.value = layout.name;
    selectedRef = null;
    rebuildPreview();
  });

  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  renderPalette();
  rebuildPreview();

  return {
    update(dt, timeSec) {
      if (arena) arena.update(timeSec);

      if (topDown) {
        camera.position.set(0, layout.arenaSize * 0.95, 0.01);
        camera.lookAt(0, 0, 0);
        return;
      }

      const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 34 : 16;
      const forward = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const right = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));

      if (keys.has('KeyW')) camPos.addScaledVector(forward, speed * dt);
      if (keys.has('KeyS')) camPos.addScaledVector(forward, -speed * dt);
      if (keys.has('KeyD')) camPos.addScaledVector(right, speed * dt);
      if (keys.has('KeyA')) camPos.addScaledVector(right, -speed * dt);
      if (keys.has('KeyE')) camPos.y += speed * dt;
      if (keys.has('KeyQ')) camPos.y = Math.max(1.5, camPos.y - speed * dt);

      camera.position.copy(camPos);
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), camYaw);
      const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), camPitch);
      camera.quaternion.copy(qYaw).multiply(qPitch);
    },
    render() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    },
    getLayout() {
      return structuredClone(layout);
    },
    dispose() {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      overlay.remove();
      if (arena) arena.dispose();
      if (navGrid) navGrid.dispose();
      if (gridHelper) {
        gridHelper.geometry.dispose();
        gridHelper.material.dispose();
      }
      clearGroup(unreachableGroup);
      clearGroup(markersGroup);
    },
  };
}
