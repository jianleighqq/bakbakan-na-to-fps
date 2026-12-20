import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { createWeaponSelectUI } from './ui/weaponSelect.js';
import { createHudUI } from './ui/hud.js';
import { createDamageFeedbackUI } from './ui/damageFeedback.js';
import { createInputManager } from './input.js';
import { createArena } from './arena.js';
import { createPlayerController } from './player.js';
import { createViewmodel } from './viewmodel.js';
import { createWeaponSystem } from './weaponSystem.js';
import { createEnemyManager } from './enemies/enemyManager.js';

/**
 * Game State Machine
 * MENU: Weapon selection screen
 * PLAYING: Active 3D arena with pointer lock
 * PAUSED: Pointer lock lost (Esc) — click to resume or return to menu
 * DEAD: Player health reached 0 — show "YOU DIED" overlay
 */
const GAME_STATES = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  DEAD: 'DEAD',
};

const gameState = {
  mode: GAME_STATES.MENU,
  selectedWeapon: WEAPONS[0],
  debugVisible: false,
};

// DOM references
const canvas = document.getElementById('game-canvas');
const menuOverlay = document.getElementById('weapon-select-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseMenuBtn = document.getElementById('pause-menu-btn');

const hudUI = createHudUI();
const damageFeedbackUI = createDamageFeedbackUI({
  onBackToMenu: returnToMenu,
});

// Core runtime objects (initialized once to avoid leaking WebGL contexts/listeners)
let renderer = null;
let scene = null;
let camera = null;
let clock = null;
let player = null;
let input = null;

// Per-session objects (disposed on returnToMenu)
let currentArena = null;
let currentEnemyManager = null;
let currentViewmodel = null;
let currentWeaponSystem = null;
let unsubHit = null;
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

  player.onDamage(({ sourcePosition }) => {
    if (gameState.mode !== GAME_STATES.PLAYING) return;
    damageFeedbackUI.triggerHit(player.getPosition(), player.getYaw(), sourcePosition);
  });

  player.onPlayerDeath(() => {
    if (gameState.mode !== GAME_STATES.PLAYING) return;
    gameState.mode = GAME_STATES.DEAD;
    if (currentWeaponSystem) {
      currentWeaponSystem.cancelReload();
    }
    if (input) {
      input.exitPointerLock();
      input.resetState();
    }
    pauseOverlay.classList.add('hidden');
    damageFeedbackUI.showDeath();
  });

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
      hudUI.setDebugVisible(gameState.debugVisible);
    },
  });
}

function disposeSessionObjects() {
  if (unsubHit) {
    unsubHit();
    unsubHit = null;
  }
  if (currentWeaponSystem) {
    currentWeaponSystem.dispose();
    currentWeaponSystem = null;
  }
  if (currentViewmodel) {
    currentViewmodel.dispose();
    currentViewmodel = null;
  }
  if (currentEnemyManager) {
    currentEnemyManager.dispose();
    currentEnemyManager = null;
  }
  if (currentArena) {
    currentArena.dispose();
    currentArena = null;
  }
}

function stopLoop() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}

function animate() {
  if (
    gameState.mode !== GAME_STATES.PLAYING &&
    gameState.mode !== GAME_STATES.PAUSED &&
    gameState.mode !== GAME_STATES.DEAD
  ) {
    return;
  }

  animationFrameId = requestAnimationFrame(animate);

  // Clamp delta time so tab-switching doesn't cause giant physics jumps
  const dt = Math.min(clock.getDelta(), 0.05);

  fpsAccumTime += dt;
  fpsFrameCount += 1;
  if (fpsAccumTime >= 0.25) {
    displayedFps = Math.round(fpsFrameCount / fpsAccumTime);
    fpsAccumTime = 0;
    fpsFrameCount = 0;
  }

  damageFeedbackUI.update(dt);

  if (
    gameState.mode === GAME_STATES.PLAYING &&
    currentArena &&
    currentEnemyManager &&
    currentWeaponSystem &&
    currentViewmodel
  ) {
    // Debug spawn keys (T = 1 enemy, Y = 5 enemies) only active when F3 debug overlay is on
    if (gameState.debugVisible) {
      if (input.consumeSpawnOnePressed()) {
        currentEnemyManager.spawnRandom();
      }
      if (input.consumeSpawnGroupPressed()) {
        currentEnemyManager.spawnGroup(5);
      }
    } else {
      input.consumeSpawnOnePressed();
      input.consumeSpawnGroupPressed();
    }

    // Update player movement (with ADS speed/sensitivity scaling)
    player.update(dt, input, currentArena, {
      isAds: currentWeaponSystem.isAds(),
      sensitivityScale: currentWeaponSystem.getSensitivityScale(),
    });

    // Update weapon firing, reload, spread, recoil, and tracer/impact pools
    currentWeaponSystem.update(dt, input);

    // Update enemies, AI steering, projectiles, and blood bursts
    currentEnemyManager.update(dt);

    // Update viewmodel procedural animations
    const vel = player.getVelocity();
    currentViewmodel.update(dt, {
      speed: Math.hypot(vel.x, vel.z),
      isGrounded: player.isGrounded(),
      isSprinting: player.isSprinting(),
      isAds: currentWeaponSystem.isAds(),
      isScoped: currentWeaponSystem.isScoped(),
      isReloading: currentWeaponSystem.isReloading(),
      reloadProgress: currentWeaponSystem.getReloadProgress(),
    });

    // Update HUD (crosshair, hit marker, floating damage, ammo, F3 debug)
    hudUI.update(dt, {
      weaponSystem: currentWeaponSystem,
      player,
      enemyManager: currentEnemyManager,
      camera,
      fps: displayedFps,
      debugVisible: gameState.debugVisible,
    });
  }

  // World pass + depth-cleared viewmodel pass
  renderer.render(scene, camera);
  if (currentViewmodel && gameState.mode !== GAME_STATES.DEAD) {
    currentViewmodel.render(renderer);
  }
}

function startGame(weapon) {
  gameState.selectedWeapon = weapon;
  gameState.mode = GAME_STATES.PLAYING;

  ensureCoreInitialized();
  stopLoop();
  disposeSessionObjects();
  damageFeedbackUI.reset();

  currentArena = createArena(scene);
  player.reset(currentArena.spawnPoint);

  currentEnemyManager = createEnemyManager({
    scene,
    arena: currentArena,
    player,
  });

  const aspect = window.innerWidth / window.innerHeight;
  currentViewmodel = createViewmodel(weapon, aspect);
  currentWeaponSystem = createWeaponSystem({
    weapon,
    scene,
    camera,
    player,
    viewmodel: currentViewmodel,
    arena: currentArena,
    enemyManager: currentEnemyManager,
  });

  unsubHit = currentWeaponSystem.on('hit', (hit) => {
    if (!hit.isEnemy) return;
    hudUI.triggerHitMarker({ isHeadshot: hit.isHeadshot, killed: hit.killed });
    hudUI.spawnDamageNumber(hit.point, hit.damage, hit.isHeadshot);
  });

  input.resetState();

  weaponSelectUI.hide();
  pauseOverlay.classList.add('hidden');
  hudUI.show(weapon);
  hudUI.setDebugVisible(gameState.debugVisible);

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
  if (currentWeaponSystem) {
    currentWeaponSystem.cancelReload();
  }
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

  disposeSessionObjects();
  damageFeedbackUI.reset();

  hudUI.hide();
  pauseOverlay.classList.add('hidden');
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

// Keep renderer and both cameras in sync with the window
window.addEventListener('resize', () => {
  if (!renderer || !camera) return;
  const aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  if (currentViewmodel) {
    currentViewmodel.resize(aspect);
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
});
