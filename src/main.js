import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { createWeaponSelectUI } from './ui/weaponSelect.js';
import { createInputManager } from './input.js';
import { createArena } from './arena.js';
import { createPlayerController } from './player.js';

/**
 * Game State Machine
 * MENU: Weapon selection screen
 * PLAYING: Active 3D arena with pointer lock
 * PAUSED: Pointer lock lost (Esc) — click to resume or return to menu
 */
const GAME_STATES = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
};

const gameState = {
  mode: GAME_STATES.MENU,
  selectedWeapon: WEAPONS[0],
  debugVisible: false,
};

// DOM references
const canvas = document.getElementById('game-canvas');
const menuOverlay = document.getElementById('weapon-select-overlay');
const hudOverlay = document.getElementById('hud-overlay');
const hudWeaponLabel = document.getElementById('hud-weapon-label');
const hudWeaponDot = document.getElementById('hud-weapon-dot');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseMenuBtn = document.getElementById('pause-menu-btn');
const debugOverlay = document.getElementById('debug-overlay');
const debugFpsEl = document.getElementById('debug-fps');
const debugPosEl = document.getElementById('debug-pos');

// Core runtime objects (initialized once to avoid leaking WebGL contexts/listeners)
let renderer = null;
let scene = null;
let camera = null;
let clock = null;
let player = null;
let input = null;
let currentArena = null;
let animationFrameId = null;

// FPS smoothing state for debug overlay
let fpsAccumTime = 0;
let fpsFrameCount = 0;
let displayedFps = 0;

function ensureCoreInitialized() {
  if (renderer) return;

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

  clock = new THREE.Clock();
  player = createPlayerController(camera);

  input = createInputManager(canvas, {
    onLockAcquired() {
      if (gameState.mode === GAME_STATES.PAUSED) {
        resumeGame();
      }
    },
    onLockLost() {
      if (gameState.mode === GAME_STATES.PLAYING) {
        pauseGame();
      }
    },
    onToggleDebug() {
      if (gameState.mode === GAME_STATES.MENU) return;
      gameState.debugVisible = !gameState.debugVisible;
      debugOverlay.classList.toggle('hidden', !gameState.debugVisible);
    },
  });
}

function updateHud(weapon) {
  hudWeaponLabel.textContent = `Playing with: ${weapon.name}`;
  hudWeaponDot.style.background = weapon.color;
  hudWeaponDot.style.boxShadow = `0 0 10px ${weapon.color}`;
}

function updateDebugOverlay(dt) {
  fpsAccumTime += dt;
  fpsFrameCount += 1;
  if (fpsAccumTime >= 0.25) {
    displayedFps = Math.round(fpsFrameCount / fpsAccumTime);
    fpsAccumTime = 0;
    fpsFrameCount = 0;
  }

  if (!gameState.debugVisible) return;

  const pos = player.getPosition();
  debugFpsEl.textContent = `FPS: ${displayedFps}`;
  debugPosEl.textContent = `POS: ${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`;
}

function stopLoop() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}

function animate() {
  if (gameState.mode !== GAME_STATES.PLAYING && gameState.mode !== GAME_STATES.PAUSED) {
    return;
  }

  animationFrameId = requestAnimationFrame(animate);

  // Clamp delta time so tab-switching doesn't cause giant physics jumps
  const dt = Math.min(clock.getDelta(), 0.05);

  if (gameState.mode === GAME_STATES.PLAYING && currentArena) {
    player.update(dt, input, currentArena);
  }

  updateDebugOverlay(dt);
  renderer.render(scene, camera);
}

function startGame(weapon) {
  gameState.selectedWeapon = weapon;
  gameState.mode = GAME_STATES.PLAYING;

  ensureCoreInitialized();
  stopLoop();

  // Dispose previous arena if returning from an earlier session
  if (currentArena) {
    currentArena.dispose();
    currentArena = null;
  }

  currentArena = createArena(scene);
  player.reset(currentArena.spawnPoint);
  input.resetState();

  updateHud(weapon);
  weaponSelectUI.hide();
  pauseOverlay.classList.add('hidden');
  hudOverlay.classList.remove('hidden');
  debugOverlay.classList.toggle('hidden', !gameState.debugVisible);

  // Reset clock & FPS counters before starting loop
  clock.getDelta();
  fpsAccumTime = 0;
  fpsFrameCount = 0;

  input.requestPointerLock();
  animate();
}

function pauseGame() {
  if (gameState.mode !== GAME_STATES.PLAYING) return;
  gameState.mode = GAME_STATES.PAUSED;
  input.resetState();
  pauseOverlay.classList.remove('hidden');
}

function resumeGame() {
  if (gameState.mode !== GAME_STATES.PAUSED) return;
  gameState.mode = GAME_STATES.PLAYING;
  pauseOverlay.classList.add('hidden');
  input.resetState();
  clock.getDelta();
}

function returnToMenu() {
  if (gameState.mode === GAME_STATES.MENU) return;

  gameState.mode = GAME_STATES.MENU;
  stopLoop();

  if (input) {
    input.exitPointerLock();
    input.resetState();
  }

  if (currentArena) {
    currentArena.dispose();
    currentArena = null;
  }

  hudOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  debugOverlay.classList.add('hidden');
  weaponSelectUI.show();
}

// Mount weapon selection menu
const weaponSelectUI = createWeaponSelectUI({
  container: menuOverlay,
  weapons: WEAPONS,
  initialWeaponId: gameState.selectedWeapon.id,
  onStart: startGame,
});

// Click anywhere on pause overlay (except the menu button) to resume and re-lock pointer
pauseOverlay.addEventListener('click', (event) => {
  if (event.target === pauseMenuBtn) return;
  if (gameState.mode === GAME_STATES.PAUSED && input) {
    input.requestPointerLock();
    // If pointer lock succeeds, onLockAcquired calls resumeGame()
  }
});

pauseMenuBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  returnToMenu();
});

// Fallback Escape pause in case pointer lock was not active
window.addEventListener('keydown', (event) => {
  if (
    event.key === 'Escape' &&
    gameState.mode === GAME_STATES.PLAYING &&
    input &&
    !input.isPointerLocked()
  ) {
    pauseGame();
  }
});

// Keep renderer and camera aspect ratio in sync with the window
window.addEventListener('resize', () => {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
