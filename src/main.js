import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { createWeaponSelectUI } from './ui/weaponSelect.js';
import { createHudUI } from './ui/hud.js';
import { createDamageFeedbackUI } from './ui/damageFeedback.js';
import { createGameOverUI } from './ui/gameOver.js';
import { createInputManager } from './input.js';
import { createArena } from './arena.js';
import { createPlayerController } from './player.js';
import { createViewmodel } from './viewmodel.js';
import { createWeaponSystem } from './weaponSystem.js';
import { createEnemyManager } from './enemies/enemyManager.js';
import { GAME_STATES, createGameState } from './game/gameState.js';
import { createScoreSystem } from './game/score.js';
import { createWaveManager } from './game/waveManager.js';
import { createPickupManager } from './game/pickups.js';

const gameState = createGameState(WEAPONS[0]);
let debugVisible = false;
let stateBeforePause = GAME_STATES.PLAYING;

// DOM references
const canvas = document.getElementById('game-canvas');
const menuOverlay = document.getElementById('weapon-select-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseMenuBtn = document.getElementById('pause-menu-btn');
const gameOverOverlay = document.getElementById('game-over-overlay');

const hudUI = createHudUI();
const damageFeedbackUI = createDamageFeedbackUI();
const scoreSystem = createScoreSystem();

// Core runtime objects (initialized once to avoid leaking WebGL contexts/listeners)
let renderer = null;
let scene = null;
let camera = null;
let clock = null;
let player = null;
let input = null;

// Per-session objects (disposed on returnToMenu / restart)
let currentArena = null;
let currentEnemyManager = null;
let currentViewmodel = null;
let currentWeaponSystem = null;
let currentWaveManager = null;
let currentPickupManager = null;
let sessionUnsubs = [];
let animationFrameId = null;

// FPS smoothing state for debug overlay
let fpsAccumTime = 0;
let fpsFrameCount = 0;
let displayedFps = 0;

function isActiveGameplayState(state) {
  return state === GAME_STATES.PLAYING || state === GAME_STATES.COUNTDOWN;
}

// React centrally to state transitions
gameState.onStateChange((from, to) => {
  if (to === GAME_STATES.PAUSED) {
    stateBeforePause = from === GAME_STATES.COUNTDOWN ? GAME_STATES.COUNTDOWN : GAME_STATES.PLAYING;
    if (currentWeaponSystem) currentWeaponSystem.cancelReload();
    if (input) input.resetState();
    pauseOverlay.classList.remove('hidden');
  } else if (from === GAME_STATES.PAUSED && isActiveGameplayState(to)) {
    pauseOverlay.classList.add('hidden');
    if (input) input.resetState();
    if (clock) clock.getDelta();
  }

  if (to === GAME_STATES.GAME_OVER) {
    if (currentWeaponSystem) currentWeaponSystem.cancelReload();
    if (input) {
      input.exitPointerLock();
      input.resetState();
    }
    pauseOverlay.classList.add('hidden');
    hudUI.hide();
    scoreSystem.commitBestRecords();
    gameOverUI.show(scoreSystem.getStats(), gameState.getSelectedWeapon());
  }
});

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

  player.onDamage(({ amount, sourcePosition }) => {
    if (!isActiveGameplayState(gameState.getState())) return;
    scoreSystem.recordDamageTaken(amount);
    damageFeedbackUI.triggerHit(player.getPosition(), player.getYaw(), sourcePosition);
  });

  player.onPlayerDeath(() => {
    if (!isActiveGameplayState(gameState.getState())) return;
    gameState.setState(GAME_STATES.GAME_OVER);
  });

  input = createInputManager(canvas, {
    onLockAcquired() {
      if (gameState.is(GAME_STATES.PAUSED)) {
        gameState.setState(stateBeforePause);
      }
    },
    onLockLost() {
      if (isActiveGameplayState(gameState.getState())) {
        gameState.setState(GAME_STATES.PAUSED);
      }
    },
    onToggleDebug() {
      if (gameState.is(GAME_STATES.MENU)) return;
      debugVisible = !debugVisible;
      hudUI.setDebugVisible(debugVisible);
    },
  });
}

function disposeSessionObjects() {
  while (sessionUnsubs.length > 0) {
    const unsub = sessionUnsubs.pop();
    if (typeof unsub === 'function') unsub();
  }
  if (currentWaveManager) {
    currentWaveManager.dispose();
    currentWaveManager = null;
  }
  if (currentPickupManager) {
    currentPickupManager.dispose();
    currentPickupManager = null;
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
  const state = gameState.getState();
  if (state === GAME_STATES.MENU) return;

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
    isActiveGameplayState(state) &&
    currentArena &&
    currentEnemyManager &&
    currentWeaponSystem &&
    currentViewmodel &&
    currentWaveManager &&
    currentPickupManager
  ) {
    // Debug spawn keys (T = 1, Y = 5) only active when F3 debug overlay is on
    if (debugVisible) {
      if (input.consumeSpawnOnePressed()) currentEnemyManager.spawnRandom();
      if (input.consumeSpawnGroupPressed()) currentEnemyManager.spawnGroup(5);
    } else {
      input.consumeSpawnOnePressed();
      input.consumeSpawnGroupPressed();
    }

    scoreSystem.update(dt);

    player.update(dt, input, currentArena, {
      isAds: currentWeaponSystem.isAds(),
      sensitivityScale: currentWeaponSystem.getSensitivityScale(),
    });

    currentWeaponSystem.update(dt, input);
    currentEnemyManager.update(dt);
    currentWaveManager.update(dt);
    currentPickupManager.update(dt);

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

    hudUI.update(dt, {
      weaponSystem: currentWeaponSystem,
      player,
      enemyManager: currentEnemyManager,
      waveManager: currentWaveManager,
      scoreSystem,
      arena: currentArena,
      camera,
      fps: displayedFps,
      debugVisible,
    });
  }

  // World pass + depth-cleared viewmodel pass
  renderer.render(scene, camera);
  if (currentViewmodel && state !== GAME_STATES.GAME_OVER) {
    currentViewmodel.render(renderer);
  }
}

function startGame(weapon) {
  gameState.setSelectedWeapon(weapon);

  ensureCoreInitialized();
  stopLoop();
  disposeSessionObjects();

  scoreSystem.reset();
  damageFeedbackUI.reset();
  gameOverUI.hide();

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

  currentPickupManager = createPickupManager({
    scene,
    player,
    weaponSystem: currentWeaponSystem,
  });

  currentWaveManager = createWaveManager({
    enemyManager: currentEnemyManager,
  });

  // Subscribe to session events
  sessionUnsubs.push(
    currentWeaponSystem.on('shoot', ({ hitEnemy }) => {
      scoreSystem.recordShotFired();
      if (hitEnemy) scoreSystem.recordShotHit();
    }),
    currentWeaponSystem.on('hit', (hit) => {
      if (!hit.isEnemy) return;
      hudUI.triggerHitMarker({ isHeadshot: hit.isHeadshot, killed: hit.killed });
      hudUI.spawnDamageNumber(hit.point, hit.damage, hit.isHeadshot);
    }),
    currentEnemyManager.on('enemyKilled', (enemy) => {
      const isHeadshot = Boolean(enemy.lastHitHeadshot);
      scoreSystem.recordKill({
        baseScore: enemy.type.scoreValue,
        isHeadshot,
      });
      hudUI.addKillFeedEntry({
        enemyName: enemy.type.name,
        color: enemy.type.color,
        isHeadshot,
      });
      currentPickupManager.tryDropAt(enemy.getPosition());
    }),
    currentPickupManager.onPickup(({ label }) => {
      hudUI.showPickupToast(label);
    }),
    currentWaveManager.onWaveCountdown(({ wave, secondsLeft, isBossWave }) => {
      if (isActiveGameplayState(gameState.getState())) {
        gameState.setState(GAME_STATES.COUNTDOWN);
      }
      const prefix = isBossWave ? `BOSS WAVE ${wave}` : `WAVE ${wave}`;
      hudUI.showBanner(`${prefix} STARTS IN ${secondsLeft}...`, {
        duration: 1.1,
        isBoss: isBossWave,
      });
    }),
    currentWaveManager.onWaveStart(({ wave, isBossWave }) => {
      if (isActiveGameplayState(gameState.getState())) {
        gameState.setState(GAME_STATES.PLAYING);
      }
      scoreSystem.recordWaveReached(wave);
      hudUI.showBanner(
        isBossWave ? `WAVE ${wave} — TITAN BOSS INCOMING!` : `WAVE ${wave}`,
        { duration: 2.0, isBoss: isBossWave }
      );
    }),
    currentWaveManager.onWaveCleared(({ wave }) => {
      const bonus = scoreSystem.recordWaveCleared(wave);
      hudUI.showBanner(`WAVE ${wave} CLEARED! +${bonus}`, { duration: 1.9 });
    })
  );

  input.resetState();
  weaponSelectUI.hide();
  pauseOverlay.classList.add('hidden');
  hudUI.show(weapon);
  hudUI.setDebugVisible(debugVisible);

  gameState.setState(GAME_STATES.COUNTDOWN);
  currentWaveManager.start();

  clock.getDelta();
  fpsAccumTime = 0;
  fpsFrameCount = 0;

  input.requestPointerLock();
  animate();
}

function returnToMenu() {
  if (gameState.is(GAME_STATES.MENU)) return;

  gameState.setState(GAME_STATES.MENU);
  stopLoop();

  if (input) {
    input.exitPointerLock();
    input.resetState();
  }

  disposeSessionObjects();
  damageFeedbackUI.reset();
  gameOverUI.hide();
  hudUI.hide();
  pauseOverlay.classList.add('hidden');
  weaponSelectUI.show();
}

// Mount UI overlays
const weaponSelectUI = createWeaponSelectUI({
  container: menuOverlay,
  weapons: WEAPONS,
  initialWeaponId: gameState.getSelectedWeapon().id,
  onStart: startGame,
});

const gameOverUI = createGameOverUI({
  container: gameOverOverlay,
  onPlayAgain: () => startGame(gameState.getSelectedWeapon()),
  onMainMenu: returnToMenu,
});

// Click anywhere on pause overlay (except the menu button) to resume and re-lock pointer
pauseOverlay.addEventListener('click', (event) => {
  if (event.target === pauseMenuBtn) return;
  if (gameState.is(GAME_STATES.PAUSED) && input) {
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
    isActiveGameplayState(gameState.getState()) &&
    input &&
    !input.isPointerLocked()
  ) {
    gameState.setState(GAME_STATES.PAUSED);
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
