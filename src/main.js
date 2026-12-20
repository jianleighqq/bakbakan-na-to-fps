import * as THREE from 'three';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './ui/terminal.css';
import { KNIFE_WEAPON, PISTOL_WEAPON, PRIMARY_WEAPONS, WEAPONS, buildLoadout } from './weapons.js';
import { preloadWeaponModels } from './assets/modelLoader.js';
import { renderWeaponPreviews } from './assets/modelPreview.js';
import { createWeaponSelectUI } from './ui/weaponSelect.js';
import { createHudUI } from './ui/hud.js';
import { createDamageFeedbackUI } from './ui/damageFeedback.js';
import { createGameOverUI } from './ui/gameOver.js';
import { createPauseUI } from './ui/pauseMenu.js';
import { createSettingsUI } from './ui/settings.js';
import { createInputManager } from './input.js';
import { createArena } from './arena.js';
import { getSelectedLevel } from './levels/index.js';
import { createPlayerController } from './player.js';
import { createViewmodel } from './viewmodel.js';
import { createWeaponSystem } from './weaponSystem.js';
import { createEnemyManager } from './enemies/enemyManager.js';
import { createNavGrid } from './navigation/navGrid.js';
import { GAME_STATES, createGameState } from './game/gameState.js';
import { createScoreSystem } from './game/score.js';
import { createWaveManager } from './game/waveManager.js';
import { createPickupManager } from './game/pickups.js';
import { settingsStore } from './settings/settingsStore.js';
import { createAudioManager } from './audio/audioManager.js';
import { createSoundSystem } from './audio/sounds.js';
import { createParticleSystem } from './fx/particles.js';
import { createPostProcessing } from './fx/postProcessing.js';

const gameState = createGameState(PRIMARY_WEAPONS[0]);
let debugVisible = false;
let tunerActive = false;
let stateBeforePause = GAME_STATES.PLAYING;
let arenaEditor = null;
let editorAnimId = null;
let editorReturnTo = 'menu';
let editorTestActive = false;
const debugTunerEl = document.getElementById('debug-tuner');

// DOM references
const canvas = document.getElementById('game-canvas');
const menuOverlay = document.getElementById('weapon-select-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const gameOverOverlay = document.getElementById('game-over-overlay');
const settingsOverlay = document.getElementById('settings-overlay');

function checkWebGLSupport() {
  try {
    const testCanvas = document.createElement('canvas');
    const gl2 = window.WebGL2RenderingContext && testCanvas.getContext('webgl2');
    if (gl2) return true;
    const gl1 = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
    return Boolean(gl1);
  } catch {
    return false;
  }
}

if (!checkWebGLSupport()) {
  menuOverlay.innerHTML = `
    <div class="t-panel danger" style="max-width:520px;padding:32px;text-align:center;">
      <h1 class="brand-title" style="font-size:1.5rem;margin-bottom:12px;">WebGL2 Not Supported</h1>
      <p style="color:#cbd5e1;line-height:1.5;">
        Your browser or graphics driver could not initialize a WebGL2 / WebGL context.
        Please enable hardware acceleration or try a modern desktop browser (Chrome, Edge, Firefox).
      </p>
    </div>
  `;
  throw new Error('WebGL2/WebGL context is not available.');
}

let weaponPreviewMap = new Map();

const audioManager = createAudioManager();
const soundSystem = createSoundSystem(audioManager);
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
let postProcessing = null;

// Per-session objects (disposed on returnToMenu / restart)
let currentArena = null;
let currentNavGrid = null;
let navDebugVisuals = null;
let navDebugArrows = null;
let currentEnemyManager = null;
let currentViewmodel = null;
let currentWeaponSystem = null;
let currentWaveManager = null;
let currentPickupManager = null;
let currentParticles = null;
let sessionUnsubs = [];
let animationFrameId = null;

// Timing, FPS & Adaptive Safety Net state
let fpsAccumTime = 0;
let fpsFrameCount = 0;
let displayedFps = 60;
let lowFpsDuration = 0;
let adaptiveTriggeredThisSession = false;
let bossSlowMoTimer = 0;
let totalElapsed = 0;

function isActiveGameplayState(state) {
  return state === GAME_STATES.PLAYING || state === GAME_STATES.COUNTDOWN;
}

function applyRendererSettings(s) {
  if (!renderer) return;
  renderer.shadowMap.enabled = s.shadows;
  renderer.shadowMap.needsUpdate = true;
}

settingsStore.onChange(applyRendererSettings);

// React centrally to state transitions
gameState.onStateChange((from, to) => {
  if (to === GAME_STATES.PAUSED) {
    stateBeforePause = from === GAME_STATES.COUNTDOWN ? GAME_STATES.COUNTDOWN : GAME_STATES.PLAYING;
    if (currentWeaponSystem) currentWeaponSystem.cancelReload();
    if (player) player.clearCrouch();
    if (input) input.resetState();
    audioManager.setPaused(true);
    pauseUI.show();
  } else if (from === GAME_STATES.PAUSED && isActiveGameplayState(to)) {
    pauseUI.hide();
    settingsUI.close();
    if (input) input.resetState();
    audioManager.setPaused(false);
    if (clock) clock.getDelta();
  }

  if (to === GAME_STATES.GAME_OVER) {
    if (currentWeaponSystem) currentWeaponSystem.cancelReload();
    if (player) player.clearCrouch();
    if (input) {
      input.exitPointerLock();
      input.resetState();
    }
    soundSystem.stopMusic();
    soundSystem.playGameOver();
    pauseUI.hide();
    settingsUI.close();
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
  renderer.shadowMap.enabled = settingsStore.get().shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(
    settingsStore.get().fov,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

  postProcessing = createPostProcessing(renderer, scene, camera);

  clock = new THREE.Clock();
  player = createPlayerController(camera);

  player.onDamage(({ amount, sourcePosition }) => {
    if (!isActiveGameplayState(gameState.getState())) return;
    scoreSystem.recordDamageTaken(amount);
    soundSystem.playPlayerDamage();
    damageFeedbackUI.triggerHit(player.getPosition(), player.getYaw(), sourcePosition);
  });

  player.onFootstep((isSprinting, isCrouched) => {
    if (!isActiveGameplayState(gameState.getState())) return;
    soundSystem.playFootstep(isSprinting, isCrouched);
  });

  player.onCrouchChange((isCrouched) => {
    if (!isActiveGameplayState(gameState.getState())) return;
    soundSystem.playCrouchRustle(isCrouched);
  });

  player.onJump(() => {
    if (!isActiveGameplayState(gameState.getState())) return;
    soundSystem.playJump();
  });

  player.onLand(() => {
    if (!isActiveGameplayState(gameState.getState())) return;
    soundSystem.playLand();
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
    shouldIgnoreCKey() {
      return debugVisible && tunerActive;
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
  if (currentParticles) {
    currentParticles.dispose();
    currentParticles = null;
  }
  if (navDebugVisuals) {
    navDebugVisuals.dispose();
    navDebugVisuals = null;
  }
  if (navDebugArrows) {
    scene.remove(navDebugArrows.line);
    scene.remove(navDebugArrows.playerMarker);
    navDebugArrows.line.geometry.dispose();
    navDebugArrows.line.material.dispose();
    navDebugArrows.playerMarker.geometry.dispose();
    navDebugArrows.playerMarker.material.dispose();
    navDebugArrows = null;
  }
  currentNavGrid = null;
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
  const rawDt = Math.min(clock.getDelta(), 0.05);
  totalElapsed += rawDt;

  // Boss-kill slow motion
  let dt = rawDt;
  if (bossSlowMoTimer > 0) {
    bossSlowMoTimer = Math.max(0, bossSlowMoTimer - rawDt);
    dt = rawDt * 0.35;
  }

  // FPS counter & adaptive quality safety net
  fpsAccumTime += rawDt;
  fpsFrameCount += 1;
  if (fpsAccumTime >= 0.25) {
    displayedFps = Math.round(fpsFrameCount / fpsAccumTime);
    fpsAccumTime = 0;
    fpsFrameCount = 0;

    if (
      isActiveGameplayState(state) &&
      !adaptiveTriggeredThisSession &&
      settingsStore.get().qualityPreset !== 'low'
    ) {
      if (displayedFps < 40) {
        lowFpsDuration += 0.25;
        if (lowFpsDuration >= 4.0) {
          adaptiveTriggeredThisSession = true;
          settingsStore.applyPreset('low');
          hudUI.showPerfToast('Low FPS detected — switched to Low graphics preset');
        }
      } else {
        lowFpsDuration = 0;
      }
    }
  }

  damageFeedbackUI.update(rawDt);

  if (
    isActiveGameplayState(state) &&
    currentArena &&
    currentEnemyManager &&
    currentWeaponSystem &&
    currentViewmodel &&
    currentWaveManager &&
    currentPickupManager &&
    currentParticles
  ) {
    // Debug spawn keys (T = 1, Y = 5) & Nav debug (N) only active when F3 debug overlay is on
    if (debugVisible) {
      if (input.consumeSpawnOnePressed()) currentEnemyManager.spawnRandom();
      if (input.consumeSpawnGroupPressed()) currentEnemyManager.spawnGroup(5);
      if (input.consumeToggleNavDebugPressed() && currentNavGrid) {
        if (navDebugVisuals) {
          navDebugVisuals.dispose();
          navDebugVisuals = null;
          if (navDebugArrows) {
            scene.remove(navDebugArrows.line);
            scene.remove(navDebugArrows.playerMarker);
            navDebugArrows.line.geometry.dispose();
            navDebugArrows.line.material.dispose();
            navDebugArrows.playerMarker.geometry.dispose();
            navDebugArrows.playerMarker.material.dispose();
            navDebugArrows = null;
          }
        } else {
          navDebugVisuals = currentNavGrid.createDebugVisuals(scene);
          const arrowGeo = new THREE.BufferGeometry();
          arrowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
          const arrowMat = new THREE.LineBasicMaterial({ color: '#4ade80' });
          const arrowLine = new THREE.LineSegments(arrowGeo, arrowMat);
          arrowLine.frustumCulled = false;
          scene.add(arrowLine);

          const pGeo = new THREE.BoxGeometry(0.45, 0.25, 0.45);
          const pMat = new THREE.MeshBasicMaterial({ color: '#22d3ee' });
          const playerMarker = new THREE.Mesh(pGeo, pMat);
          scene.add(playerMarker);

          navDebugArrows = { line: arrowLine, playerMarker };
        }
      }
    } else {
      input.consumeSpawnOnePressed();
      input.consumeSpawnGroupPressed();
      input.consumeToggleNavDebugPressed();
    }

    if (navDebugArrows && currentNavGrid) {
      const pNode = currentNavGrid.getNearestNode(player.getPosition());
      if (pNode !== -1) {
        navDebugArrows.playerMarker.visible = true;
        navDebugArrows.playerMarker.position.set(
          currentNavGrid.nodeX[pNode],
          currentNavGrid.nodeY[pNode] + 0.18,
          currentNavGrid.nodeZ[pNode]
        );
      } else {
        navDebugArrows.playerMarker.visible = false;
      }

      const attr = navDebugArrows.line.geometry.getAttribute('position');
      const enemies = currentEnemyManager.getEnemies();
      let seg = 0;
      for (let i = 0; i < enemies.length && seg < 6; i++) {
        const e = enemies[i];
        if (!e.isAlive()) continue;
        const ep = e.getPosition();
        const nt = e.getNextTargetPos();
        attr.setXYZ(seg * 2, ep.x, ep.y + 0.4, ep.z);
        attr.setXYZ(seg * 2 + 1, nt.x, nt.y + 0.4, nt.z);
        seg += 1;
      }
      for (let k = seg; k < 6; k++) {
        attr.setXYZ(k * 2, 0, -100, 0);
        attr.setXYZ(k * 2 + 1, 0, -100, 0);
      }
      attr.needsUpdate = true;
    }

    scoreSystem.update(dt);

    player.update(dt, input, currentArena, {
      isAds: currentWeaponSystem.isAds(),
      isScoped: currentWeaponSystem.isScoped(),
      moveSpeedMultiplier: currentWeaponSystem.getMoveSpeedMultiplier(),
    });

    audioManager.updateListener(camera);
    soundSystem.updateHeartbeat(rawDt, player.getHealth() / player.getMaxHealth());

    currentWeaponSystem.update(dt, input);
    currentEnemyManager.update(dt, { debugMode: debugVisible });
    currentWaveManager.update(dt);
    currentPickupManager.update(dt);
    currentArena.update(totalElapsed);
    currentParticles.update(dt, currentArena.arenaHalfSize, currentArena.dustColor);

    const vel = player.getVelocity();
    currentViewmodel.update(dt, {
      speed: Math.hypot(vel.x, vel.z),
      isGrounded: player.isGrounded(),
      isSprinting: player.isSprinting(),
      isSprintFiring: currentWeaponSystem.isSprintFiring(),
      crouchAmount: player.getCrouchAmount(),
      isAds: currentWeaponSystem.isAds(),
      isScoped: currentWeaponSystem.isScoped(),
      isReloading: currentWeaponSystem.isReloading(),
      reloadProgress: currentWeaponSystem.getReloadProgress(),
    });

    hudUI.update(rawDt, {
      weaponSystem: currentWeaponSystem,
      player,
      enemyManager: currentEnemyManager,
      waveManager: currentWaveManager,
      scoreSystem,
      particleSystem: currentParticles,
      audioManager,
      navGrid: currentNavGrid,
      arena: currentArena,
      camera,
      fps: displayedFps,
      debugVisible,
    });
  }

  // Render world pass (via EffectComposer when post-processing is enabled)
  const hpPct = player ? player.getHealth() / player.getMaxHealth() : 1;
  const lowHealthAmount = hpPct < 0.35 ? (0.35 - hpPct) / 0.35 : 0;

  if (settingsStore.get().postProcessing && postProcessing) {
    postProcessing.render(totalElapsed, lowHealthAmount);
  } else {
    renderer.render(scene, camera);
  }

  // Render depth-cleared viewmodel pass on top
  if (currentViewmodel && state !== GAME_STATES.GAME_OVER) {
    currentViewmodel.render(renderer);
  }
}

function startGame(weapon, overrideLayout = null) {
  audioManager.resume();
  audioManager.setPaused(false);
  gameState.setSelectedWeapon(weapon);

  ensureCoreInitialized();
  stopLoop();
  disposeSessionObjects();

  scoreSystem.reset();
  damageFeedbackUI.reset();
  gameOverUI.hide();
  bossSlowMoTimer = 0;
  lowFpsDuration = 0;
  adaptiveTriggeredThisSession = false;

  const levelLayout = overrideLayout || getSelectedLevel();
  currentArena = createArena(scene, levelLayout);
  currentNavGrid = createNavGrid(currentArena);
  player.reset(currentArena.spawnPoint, currentArena.spawnYaw);

  currentParticles = createParticleSystem(scene);
  currentEnemyManager = createEnemyManager({
    scene,
    arena: currentArena,
    player,
    navGrid: currentNavGrid,
  });

  const loadout = buildLoadout(weapon);
  const aspect = window.innerWidth / window.innerHeight;
  currentViewmodel = createViewmodel(loadout, aspect);
  currentWeaponSystem = createWeaponSystem({
    loadout,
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

  // Wire audio & particle effects to game events
  sessionUnsubs.push(
    currentWeaponSystem.on('weaponSwitch', ({ weapon: newWeapon }) => {
      soundSystem.playWeaponSwitch(newWeapon);
      hudUI.showWeaponSwitchPopup(newWeapon);
      updateTunerReadout();
    }),
    currentWeaponSystem.on('meleeSwing', ({ isHeavy }) => {
      soundSystem.playKnifeSwing(isHeavy);
    }),
    currentWeaponSystem.on('meleeWallHit', ({ point, normal, weapon: w }) => {
      soundSystem.playKnifeHitWall(point);
      currentParticles.emitSurfaceImpact(point, normal, w.color);
    }),
    currentWeaponSystem.on('shoot', ({ weapon: w, hitEnemy, muzzleWorld, direction }) => {
      scoreSystem.recordShotFired();
      if (hitEnemy) scoreSystem.recordShotHit();
      soundSystem.playWeaponShot(w.id);
      if (muzzleWorld && direction) {
        currentParticles.emitMuzzleSparks(muzzleWorld, direction, w.color);
      }
    }),
    currentWeaponSystem.on('dryFire', () => {
      soundSystem.playDryFire();
    }),
    currentWeaponSystem.on('reload', ({ phase, weapon: w }) => {
      if (phase === 'start') {
        soundSystem.playReload(w.reloadTime);
      }
    }),
    currentWeaponSystem.on('hit', (hit) => {
      if (hit.isEnemy) {
        hudUI.triggerHitMarker({ isHeadshot: hit.isHeadshot, killed: hit.killed });
        hudUI.spawnDamageNumber(hit.point, hit.damage, hit.isHeadshot);
        if (hit.weapon.type === 'melee') {
          soundSystem.playKnifeHitFlesh(hit.point, hit.isHeadshot);
        } else {
          soundSystem.playEnemyHit(hit.point, hit.isHeadshot);
        }
        currentParticles.emitBloodBurst(hit.point, '#ef4444', hit.isHeadshot ? 16 : 10);
      } else {
        currentParticles.emitSurfaceImpact(hit.point, hit.normal, hit.weapon.color);
      }
    }),
    currentEnemyManager.on('enemySpawned', (enemy) => {
      soundSystem.playEnemySpawn(enemy.getPosition());
    }),
    currentEnemyManager.on('enemyAttack', ({ position, typeId }) => {
      soundSystem.playEnemyAttack(position, typeId);
    }),
    currentEnemyManager.on('projectileImpact', (pos) => {
      soundSystem.playProjectileImpact(pos);
      currentParticles.emitSurfaceImpact(pos, new THREE.Vector3(0, 1, 0), '#c084fc');
    }),
    currentEnemyManager.on('enemyKilled', (enemy) => {
      const isHeadshot = Boolean(enemy.lastHitHeadshot);
      const pos = enemy.getPosition();

      scoreSystem.recordKill({
        baseScore: enemy.type.scoreValue,
        isHeadshot,
        weaponName: enemy.lastHitWeaponName || 'Unknown',
        isMelee: Boolean(enemy.lastHitIsMelee),
      });
      hudUI.addKillFeedEntry({
        enemyName: enemy.type.name,
        color: enemy.type.color,
        isHeadshot,
      });
      soundSystem.playEnemyDeath(pos);
      currentParticles.emitEnemyExplosion(pos, enemy.type.color, Boolean(enemy.type.isBoss));

      if (enemy.type.isBoss) {
        bossSlowMoTimer = 0.45;
      }

      currentPickupManager.tryDropAt(pos);
    }),
    currentPickupManager.onPickup(({ type, label }) => {
      hudUI.showPickupToast(label);
      soundSystem.playPickup(type);
      currentParticles.emitPickupSparkle(
        player.getPosition(),
        type === 'health' ? '#4ade80' : '#38bdf8'
      );
    }),
    currentWaveManager.onWaveCountdown(({ wave, secondsLeft, isBossWave }) => {
      if (isActiveGameplayState(gameState.getState())) {
        gameState.setState(GAME_STATES.COUNTDOWN);
      }
      soundSystem.setMusicIntensity(0);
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
      soundSystem.setMusicIntensity(isBossWave ? 2 : 1);
      if (isBossWave) {
        soundSystem.playBossWarning();
      } else {
        soundSystem.playWaveStart();
      }
      hudUI.showBanner(
        isBossWave ? `WAVE ${wave} — TITAN BOSS INCOMING!` : `WAVE ${wave}`,
        { duration: 2.0, isBoss: isBossWave }
      );
    }),
    currentWaveManager.onWaveCleared(({ wave }) => {
      const bonus = scoreSystem.recordWaveCleared(wave);
      soundSystem.playWaveCleared();
      soundSystem.setMusicIntensity(0);
      hudUI.showBanner(`WAVE ${wave} CLEARED! +${bonus}`, { duration: 1.9 });
    })
  );

  input.resetState();
  weaponSelectUI.hide();
  pauseUI.hide();
  hudUI.show(loadout);
  hudUI.setDebugVisible(debugVisible);

  gameState.setState(GAME_STATES.COUNTDOWN);
  soundSystem.playDraw();
  soundSystem.startMusic();
  currentWaveManager.start();

  clock.getDelta();
  fpsAccumTime = 0;
  fpsFrameCount = 0;

  input.requestPointerLock();
  animate();
}

function stopEditorLoop() {
  if (editorAnimId !== null) {
    cancelAnimationFrame(editorAnimId);
    editorAnimId = null;
  }
}

function closeArenaEditor(restoreView = true) {
  stopEditorLoop();
  if (arenaEditor) {
    arenaEditor.dispose();
    arenaEditor = null;
  }
  if (!restoreView) return;
  if (editorReturnTo === 'paused' && currentArena) {
    pauseUI.show();
    animate();
  } else {
    weaponSelectUI.show();
  }
}

async function openArenaEditor(from = 'menu') {
  if (arenaEditor) return;
  editorReturnTo = from;
  ensureCoreInitialized();
  stopLoop();

  if (input && input.isPointerLocked()) {
    input.exitPointerLock();
  }
  weaponSelectUI.hide();
  pauseUI.hide();
  settingsUI.close();

  const { createArenaEditor } = await import('./editor/arenaEditor.js');
  arenaEditor = createArenaEditor({
    renderer,
    onExit: () => closeArenaEditor(true),
    onTestPlay: (draftLayout) => {
      closeArenaEditor(false);
      editorTestActive = true;
      startGame(gameState.getSelectedWeapon(), draftLayout);
    },
    onSavedCustom: () => {
      // Refresh level dropdown when returning to menu
    },
  });

  let lastTime = performance.now();
  function editorFrame(now) {
    if (!arenaEditor) return;
    editorAnimId = requestAnimationFrame(editorFrame);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    arenaEditor.update(dt, now / 1000);
    arenaEditor.render();
  }
  editorAnimId = requestAnimationFrame(editorFrame);
}

function returnToMenu() {
  if (gameState.is(GAME_STATES.MENU)) return;

  gameState.setState(GAME_STATES.MENU);
  stopLoop();
  soundSystem.stopMusic();

  if (input) {
    input.exitPointerLock();
    input.resetState();
  }
  if (player) player.clearCrouch();

  disposeSessionObjects();
  damageFeedbackUI.reset();
  gameOverUI.hide();
  settingsUI.close();
  hudUI.hide();
  pauseUI.hide();

  if (editorTestActive) {
    editorTestActive = false;
    openArenaEditor('menu');
    return;
  }

  weaponSelectUI.show();
}

// Mount UI overlays
const settingsUI = createSettingsUI({
  container: settingsOverlay,
  onUiClick: () => {
    audioManager.resume();
    soundSystem.playUiClick();
  },
  onUiHover: () => soundSystem.playUiHover(),
});

const weaponSelectUI = createWeaponSelectUI({
  container: menuOverlay,
  weapons: PRIMARY_WEAPONS,
  pistolWeapon: PISTOL_WEAPON,
  knifeWeapon: KNIFE_WEAPON,
  initialWeaponId: gameState.getSelectedWeapon().id,
  onStart: startGame,
  onOpenSettings: () => settingsUI.open(),
  onOpenEditor: () => openArenaEditor('menu'),
  isSettingsOpen: () => settingsUI.isOpen(),
  onUiClick: () => {
    audioManager.resume();
    soundSystem.playUiClick();
  },
  onUiHover: () => soundSystem.playUiHover(),
});

// Preload all 5 weapon .glb models in background on menu startup
preloadWeaponModels(WEAPONS, (progress, loaded, total) => {
  weaponSelectUI.setLoadingProgress(progress, loaded, total);
}).then(() => {
  weaponPreviewMap = renderWeaponPreviews(WEAPONS);
  weaponSelectUI.setPreviewImages(weaponPreviewMap);
});

const gameOverUI = createGameOverUI({
  container: gameOverOverlay,
  getWeaponPreviewUrl: (id) => weaponPreviewMap.get(id),
  onPlayAgain: () => startGame(gameState.getSelectedWeapon()),
  onMainMenu: returnToMenu,
  onUiClick: () => {
    audioManager.resume();
    soundSystem.playUiClick();
  },
  onUiHover: () => soundSystem.playUiHover(),
});

const pauseUI = createPauseUI({
  container: pauseOverlay,
  isSettingsOpen: () => settingsUI.isOpen(),
  onResumeRequest: () => {
    if (gameState.is(GAME_STATES.PAUSED) && input) {
      input.requestPointerLock();
    }
  },
  onOpenSettings: () => settingsUI.open(),
  onReturnToMenu: returnToMenu,
  onUiClick: () => {
    audioManager.resume();
    soundSystem.playUiClick();
  },
  onUiHover: () => soundSystem.playUiHover(),
});

// Fallback Escape pause & Dev F4 Model Tuner (when F3 debug overlay is on)
function updateTunerReadout() {
  if (!debugTunerEl) return;
  if (!debugVisible || !tunerActive || !currentViewmodel) {
    debugTunerEl.classList.add('hidden');
    return;
  }
  const cfg = currentViewmodel.getActiveModelConfig();
  debugTunerEl.classList.remove('hidden');
  debugTunerEl.textContent =
    `TUNER [F4]: pos=[${cfg.positionOffset.join(', ')}] rot=[${cfg.rotationOffsetDeg.join(', ')}] scale=${cfg.scale} (C=copy)`;
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'F5' && !event.repeat) {
    if (arenaEditor) return; // editor handles its own F5 exit
    if (gameState.is(GAME_STATES.MENU) && !settingsUI.isOpen()) {
      event.preventDefault();
      openArenaEditor('menu');
      return;
    }
    if (debugVisible && (isActiveGameplayState(gameState.getState()) || gameState.is(GAME_STATES.PAUSED))) {
      event.preventDefault();
      if (isActiveGameplayState(gameState.getState())) {
        gameState.setState(GAME_STATES.PAUSED);
      }
      openArenaEditor('paused');
      return;
    }
  }

  if (arenaEditor) return;

  if (event.key === 'Escape') {
    if (settingsUI.isOpen()) {
      settingsUI.close();
      return;
    }
    if (
      isActiveGameplayState(gameState.getState()) &&
      input &&
      !input.isPointerLocked()
    ) {
      gameState.setState(GAME_STATES.PAUSED);
    }
    return;
  }

  if (debugVisible && event.code === 'F4' && !event.repeat && currentViewmodel) {
    event.preventDefault();
    tunerActive = !tunerActive;
    updateTunerReadout();
    return;
  }

  if (!debugVisible || !tunerActive || !currentViewmodel) return;

  const shift = event.shiftKey;
  const posStep = 0.01;
  const rotStep = 5;
  let handled = true;

  if (event.code === 'ArrowLeft') {
    if (shift) currentViewmodel.nudgeActiveModel(0, 0, 0, 0, -rotStep, 0, 0);
    else currentViewmodel.nudgeActiveModel(-posStep, 0, 0, 0, 0, 0, 0);
  } else if (event.code === 'ArrowRight') {
    if (shift) currentViewmodel.nudgeActiveModel(0, 0, 0, 0, rotStep, 0, 0);
    else currentViewmodel.nudgeActiveModel(posStep, 0, 0, 0, 0, 0, 0);
  } else if (event.code === 'ArrowUp') {
    if (shift) currentViewmodel.nudgeActiveModel(0, 0, 0, rotStep, 0, 0, 0);
    else currentViewmodel.nudgeActiveModel(0, posStep, 0, 0, 0, 0, 0);
  } else if (event.code === 'ArrowDown') {
    if (shift) currentViewmodel.nudgeActiveModel(0, 0, 0, -rotStep, 0, 0, 0);
    else currentViewmodel.nudgeActiveModel(0, -posStep, 0, 0, 0, 0, 0);
  } else if (event.code === 'PageUp') {
    if (shift) currentViewmodel.nudgeActiveModel(0, 0, 0, 0, 0, rotStep, 0);
    else currentViewmodel.nudgeActiveModel(0, 0, -posStep, 0, 0, 0, 0);
  } else if (event.code === 'PageDown') {
    if (shift) currentViewmodel.nudgeActiveModel(0, 0, 0, 0, 0, -rotStep, 0);
    else currentViewmodel.nudgeActiveModel(0, 0, posStep, 0, 0, 0, 0);
  } else if (event.code === 'Equal') {
    currentViewmodel.nudgeActiveModel(0, 0, 0, 0, 0, 0, 0.05);
  } else if (event.code === 'Minus') {
    currentViewmodel.nudgeActiveModel(0, 0, 0, 0, 0, 0, -0.05);
  } else if (event.code === 'KeyC' && !event.repeat) {
    const json = JSON.stringify(currentViewmodel.getActiveModelConfig(), null, 2);
    console.log('[ModelTuner Config]\n' + json);
    navigator.clipboard?.writeText(json).catch(() => {});
  } else {
    handled = false;
  }

  if (handled) {
    event.preventDefault();
    updateTunerReadout();
  }
});

// Keep renderer, post-processing composer, and both cameras in sync with the window
window.addEventListener('resize', () => {
  if (!renderer || !camera) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  const aspect = width / height;

  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  if (currentViewmodel) {
    currentViewmodel.resize(aspect);
  }
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  if (postProcessing) {
    postProcessing.resize(width, height, pixelRatio);
  }
});
