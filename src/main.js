import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { createWeaponSelectUI } from './ui/weaponSelect.js';

/**
 * Game State Machine
 * Step 1 supports two states: MENU (weapon select) and PLAYING (3D arena).
 */
const GAME_STATES = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
};

const gameState = {
  mode: GAME_STATES.MENU,
  selectedWeapon: WEAPONS[0],
};

// DOM references
const canvas = document.getElementById('game-canvas');
const menuOverlay = document.getElementById('weapon-select-overlay');
const hudOverlay = document.getElementById('hud-overlay');
const hudWeaponLabel = document.getElementById('hud-weapon-label');
const hudWeaponDot = document.getElementById('hud-weapon-dot');

// Three.js core objects (lazily initialized on first game start)
let renderer = null;
let scene = null;
let camera = null;
let clock = null;
let animationFrameId = null;

/**
 * Initialize the Three.js WebGL2 renderer, scene, camera, lighting, and
 * placeholder floor. Reuses the existing context if already created to avoid
 * leaking WebGL contexts when toggling between MENU and PLAYING.
 */
function ensureSceneInitialized() {
  if (renderer) return;

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#060911');
  scene.fog = new THREE.Fog('#060911', 25, 95);

  camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );
  // Eye height (~1.7m) looking slightly forward down the arena
  camera.position.set(0, 1.7, 5);
  camera.lookAt(0, 1.2, 0);

  // Lighting: soft ambient fill + key directional light
  const ambientLight = new THREE.AmbientLight('#94a3b8', 0.7);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight('#e0f2fe', 1.4);
  dirLight.position.set(12, 24, 14);
  scene.add(dirLight);

  // Placeholder floor + sci-fi grid reference
  const floorGeo = new THREE.PlaneGeometry(120, 120);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.85,
    metalness: 0.15,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const grid = new THREE.GridHelper(120, 60, '#38bdf8', '#1e293b');
  grid.position.y = 0.01;
  scene.add(grid);

  clock = new THREE.Clock();
}

/**
 * Update HUD text and accent dot to reflect the active weapon.
 * @param {object} weapon
 */
function updateHud(weapon) {
  hudWeaponLabel.textContent = `Playing with: ${weapon.name}`;
  hudWeaponDot.style.background = weapon.color;
  hudWeaponDot.style.boxShadow = `0 0 10px ${weapon.color}`;
}

/**
 * Main requestAnimationFrame loop using delta time.
 */
function animate() {
  if (gameState.mode !== GAME_STATES.PLAYING) return;

  animationFrameId = requestAnimationFrame(animate);

  // Delta time in seconds (will drive movement, recoil, and timers in later steps)
  const deltaTime = clock.getDelta();
  void deltaTime;

  renderer.render(scene, camera);
}

/**
 * Transition from MENU -> PLAYING.
 * @param {object} weapon
 */
function startGame(weapon) {
  gameState.selectedWeapon = weapon;
  gameState.mode = GAME_STATES.PLAYING;

  ensureSceneInitialized();
  updateHud(weapon);

  weaponSelectUI.hide();
  hudOverlay.classList.remove('hidden');

  // Reset clock delta so the first frame doesn't jump after sitting in the menu
  clock.getDelta();

  // Request pointer lock on the canvas (may be rejected if browser blocks it)
  if (canvas.requestPointerLock) {
    try {
      const lockPromise = canvas.requestPointerLock();
      if (lockPromise && typeof lockPromise.catch === 'function') {
        lockPromise.catch(() => {});
      }
    } catch {
      // Ignore pointer lock errors in restricted environments
    }
  }

  animate();
}

/**
 * Transition from PLAYING -> MENU.
 */
function returnToMenu() {
  if (gameState.mode === GAME_STATES.MENU) return;

  gameState.mode = GAME_STATES.MENU;

  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  if (document.pointerLockElement === canvas && document.exitPointerLock) {
    document.exitPointerLock();
  }

  hudOverlay.classList.add('hidden');
  weaponSelectUI.show();
}

// Mount the weapon selection menu
const weaponSelectUI = createWeaponSelectUI({
  container: menuOverlay,
  weapons: WEAPONS,
  initialWeaponId: gameState.selectedWeapon.id,
  onStart: startGame,
});

// Keep renderer and camera aspect ratio in sync with the window
window.addEventListener('resize', () => {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Pressing Esc exits pointer lock natively in browsers, triggering pointerlockchange
document.addEventListener('pointerlockchange', () => {
  if (
    gameState.mode === GAME_STATES.PLAYING &&
    document.pointerLockElement !== canvas
  ) {
    returnToMenu();
  }
});

// Fallback Escape listener in case pointer lock was not active
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && gameState.mode === GAME_STATES.PLAYING) {
    returnToMenu();
  }
});
