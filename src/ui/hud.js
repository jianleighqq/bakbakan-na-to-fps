import * as THREE from 'three';
import { settingsStore } from '../settings/settingsStore.js';

const DAMAGE_NUM_POOL_SIZE = 16;
const DAMAGE_NUM_DURATION = 0.65;
const KILL_FEED_MAX = 4;
const KILL_FEED_DURATION = 3.5;

/**
 * Full In-Game HUD Manager
 *
 * Manages health bar, wave banner & pickup toast, score/combo/kills,
 * kill feed, minimap radar, dynamic crosshair & hit marker, pooled floating
 * damage numbers, sniper scope, ammo/reload bar, and F3 debug overlay.
 * Caches text values so DOM updates only happen when values change.
 */
export function createHudUI() {
  const hudOverlay = document.getElementById('hud-overlay');
  const healthPanelEl = document.getElementById('health-panel');
  const healthValueEl = document.getElementById('health-value');
  const healthFillEl = document.getElementById('health-fill');
  const hudWeaponLabel = document.getElementById('hud-weapon-label');
  const hudWeaponDot = document.getElementById('hud-weapon-dot');

  const waveHudEl = document.getElementById('wave-hud');
  const waveLabelEl = document.getElementById('wave-label');
  const enemiesLeftEl = document.getElementById('enemies-left-label');
  const waveBannerEl = document.getElementById('wave-banner');
  const pickupToastEl = document.getElementById('pickup-toast');

  const scoreHudEl = document.getElementById('score-hud');
  const scoreValueEl = document.getElementById('score-value');
  const comboBadgeEl = document.getElementById('combo-badge');
  const killsValueEl = document.getElementById('kills-value');

  const killFeedEl = document.getElementById('kill-feed');
  const minimapWrapEl = document.getElementById('minimap-wrap');
  const minimapCanvas = document.getElementById('minimap-canvas');
  const minimapCtx = minimapCanvas.getContext('2d');

  const crosshairEl = document.getElementById('crosshair');
  const crosshairDot = crosshairEl.querySelector('.crosshair-dot');
  const crosshairTop = document.getElementById('crosshair-top');
  const crosshairBottom = document.getElementById('crosshair-bottom');
  const crosshairLeft = document.getElementById('crosshair-left');
  const crosshairRight = document.getElementById('crosshair-right');
  const hitMarkerEl = document.getElementById('hit-marker');

  const fpsCounterEl = document.getElementById('fps-counter');
  const perfToastEl = document.getElementById('perf-toast');

  const damageLayerEl = document.getElementById('damage-numbers-layer');
  const scopeOverlay = document.getElementById('scope-overlay');

  const ammoHudEl = document.getElementById('ammo-hud');
  const ammoCurrentEl = document.getElementById('ammo-current');
  const ammoMaxEl = document.getElementById('ammo-max');
  const ammoSepEl = ammoHudEl.querySelector('.ammo-sep');
  const ammoWeaponEl = document.getElementById('ammo-weapon-name');
  const reloadBoxEl = document.getElementById('reload-indicator');
  const reloadBarEl = document.getElementById('reload-progress-fill');

  const slotBarEl = document.getElementById('weapon-slot-bar');
  const switchPopupEl = document.getElementById('weapon-switch-popup');
  const slotBoxes = [
    slotBarEl.querySelector('[data-slot="1"]'),
    slotBarEl.querySelector('[data-slot="2"]'),
    slotBarEl.querySelector('[data-slot="3"]'),
  ];
  const slotNames = [
    document.getElementById('slot-name-1'),
    document.getElementById('slot-name-2'),
    document.getElementById('slot-name-3'),
  ];

  const debugOverlay = document.getElementById('debug-overlay');
  const debugFpsEl = document.getElementById('debug-fps');
  const debugPosEl = document.getElementById('debug-pos');
  const debugWeaponEl = document.getElementById('debug-weapon');
  const debugEnemiesEl = document.getElementById('debug-enemies');
  const debugPerfEl = document.getElementById('debug-perf');
  const debugNavEl = document.getElementById('debug-nav');
  const debugLevelEl = document.getElementById('debug-level');
  const debugCrouchEl = document.getElementById('debug-crouch');
  const crouchIndicatorEl = document.getElementById('crouch-indicator');

  let hitMarkerTimer = 0;
  let bannerTimer = 0;
  let toastTimer = 0;
  let perfToastTimer = 0;
  let switchPopupTimer = 0;

  function applySettingsToHud(s) {
    const col = s.crosshairColor;
    crosshairDot.style.background = col;
    crosshairTop.style.background = col;
    crosshairBottom.style.background = col;
    crosshairLeft.style.background = col;
    crosshairRight.style.background = col;
  }
  settingsStore.onChange(applySettingsToHud);
  applySettingsToHud(settingsStore.get());

  // Cached values to avoid redundant DOM writes
  const last = {
    hp: -1,
    wave: -1,
    enemiesLeft: -1,
    score: -1,
    combo: -1,
    kills: -1,
    ammo: -1,
    maxAmmo: -1,
    reloadPct: -1,
    activeSlot: -1,
    weaponId: '',
    crouched: false,
  };

  // Kill feed entries (capped at KILL_FEED_MAX)
  const killEntries = [];

  // Pooled floating damage numbers
  const dmgPool = [];
  for (let i = 0; i < DAMAGE_NUM_POOL_SIZE; i++) {
    const el = document.createElement('div');
    el.className = 'floating-dmg hidden';
    damageLayerEl.appendChild(el);
    dmgPool.push({
      el,
      worldPos: new THREE.Vector3(),
      age: 0,
      active: false,
    });
  }
  let dmgCursor = 0;
  const _projVec = new THREE.Vector3();

  function clearFloatingNumbers() {
    for (const slot of dmgPool) {
      slot.active = false;
      slot.el.classList.add('hidden');
    }
  }

  function clearKillFeed() {
    while (killEntries.length > 0) {
      const entry = killEntries.pop();
      entry.el.remove();
    }
  }

  function drawMinimap(player, enemyManager, arena) {
    if (!arena || !player) return;
    const size = minimapCanvas.width;
    const half = arena.arenaHalfSize;
    const scale = size / (half * 2);

    minimapCtx.clearRect(0, 0, size, size);
    minimapCtx.fillStyle = 'rgba(6, 11, 22, 0.9)';
    minimapCtx.fillRect(0, 0, size, size);

    // Draw obstacle boxes
    minimapCtx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    for (let i = 0; i < arena.colliders.length; i++) {
      const col = arena.colliders[i];
      if (col.type === 'ramp') continue;
      if (col.maxY > 5.5 && (col.maxX - col.minX > 40 || col.maxZ - col.minZ > 40)) continue;
      const x = (col.minX + half) * scale;
      const y = (col.minZ + half) * scale;
      const w = Math.max(2, (col.maxX - col.minX) * scale);
      const h = Math.max(2, (col.maxZ - col.minZ) * scale);
      minimapCtx.fillRect(x, y, w, h);
    }

    // Draw alive enemy dots
    if (enemyManager) {
      const enemies = enemyManager.getEnemies();
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.isAlive()) continue;
        const ep = e.getPosition();
        const ex = (ep.x + half) * scale;
        const ey = (ep.z + half) * scale;
        minimapCtx.fillStyle = e.type.color;
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, e.type.isBoss ? 4.2 : 2.6, 0, Math.PI * 2);
        minimapCtx.fill();
      }
    }

    // Draw player triangle with facing direction
    const pPos = player.getPosition();
    const px = (pPos.x + half) * scale;
    const py = (pPos.z + half) * scale;
    const yaw = player.getYaw();

    minimapCtx.save();
    minimapCtx.translate(px, py);
    // Camera forward is (-sin(yaw), -cos(yaw)) in XZ
    minimapCtx.rotate(-yaw);
    minimapCtx.fillStyle = '#38bdf8';
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, -5.5);
    minimapCtx.lineTo(4, 4.5);
    minimapCtx.lineTo(-4, 4.5);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.restore();
  }

  return {
    show(loadout) {
      const primary = Array.isArray(loadout) ? loadout[0] : loadout;
      if (Array.isArray(loadout)) {
        for (let i = 0; i < 3; i++) {
          if (loadout[i]) {
            slotNames[i].textContent = loadout[i].id === 'knife' ? 'Knife' : loadout[i].name;
            slotBoxes[i].style.setProperty('--slot-color', loadout[i].color);
          }
        }
      }

      hudWeaponLabel.textContent = `Playing with: ${primary.name}`;
      hudWeaponDot.style.background = primary.color;
      hudWeaponDot.style.boxShadow = `0 0 10px ${primary.color}`;

      ammoWeaponEl.textContent = primary.name;
      ammoWeaponEl.style.color = primary.color;
      reloadBarEl.style.background = primary.color;

      hudOverlay.classList.remove('hidden');
      waveHudEl.classList.remove('hidden');
      scoreHudEl.classList.remove('hidden');
      killFeedEl.classList.remove('hidden');
      minimapWrapEl.classList.remove('hidden');
      slotBarEl.classList.remove('hidden');
      ammoHudEl.classList.remove('hidden');
      crosshairEl.classList.remove('hidden');
      scopeOverlay.classList.add('hidden');
      hitMarkerEl.classList.add('hidden');
      waveBannerEl.classList.add('hidden');
      pickupToastEl.classList.add('hidden');
      switchPopupEl.classList.add('hidden');
      crouchIndicatorEl.classList.add('hidden');
      fpsCounterEl.classList.toggle('hidden', !settingsStore.get().showFps);

      clearFloatingNumbers();
      clearKillFeed();
      last.hp = -1;
      last.wave = -1;
      last.enemiesLeft = -1;
      last.score = -1;
      last.combo = -1;
      last.kills = -1;
      last.ammo = -1;
      last.maxAmmo = -1;
      last.reloadPct = -1;
      last.activeSlot = -1;
      last.weaponId = '';
      last.crouched = false;
    },

    hide() {
      hudOverlay.classList.add('hidden');
      waveHudEl.classList.add('hidden');
      scoreHudEl.classList.add('hidden');
      killFeedEl.classList.add('hidden');
      minimapWrapEl.classList.add('hidden');
      crouchIndicatorEl.classList.add('hidden');
      slotBarEl.classList.add('hidden');
      switchPopupEl.classList.add('hidden');
      ammoHudEl.classList.add('hidden');
      crosshairEl.classList.add('hidden');
      scopeOverlay.classList.add('hidden');
      debugOverlay.classList.add('hidden');
      hitMarkerEl.classList.add('hidden');
      waveBannerEl.classList.add('hidden');
      pickupToastEl.classList.add('hidden');
      fpsCounterEl.classList.add('hidden');
      perfToastEl.classList.add('hidden');

      clearFloatingNumbers();
      clearKillFeed();
    },

    setDebugVisible(visible) {
      debugOverlay.classList.toggle('hidden', !visible);
    },

    showBanner(text, { duration = 2.0, isBoss = false } = {}) {
      waveBannerEl.textContent = text;
      waveBannerEl.classList.toggle('boss', isBoss);
      waveBannerEl.classList.remove('hidden');
      bannerTimer = duration;
    },

    showPickupToast(text) {
      pickupToastEl.textContent = text;
      pickupToastEl.classList.remove('hidden');
      toastTimer = 1.6;
    },

    showPerfToast(text) {
      perfToastEl.textContent = text;
      perfToastEl.classList.remove('hidden');
      perfToastTimer = 4.0;
    },

    showWeaponSwitchPopup(weapon) {
      switchPopupEl.textContent = weapon.name;
      switchPopupEl.style.color = weapon.color;
      switchPopupEl.style.opacity = '1';
      switchPopupEl.classList.remove('hidden');
      switchPopupTimer = 1.0;
    },

    addKillFeedEntry({ enemyName, color, isHeadshot }) {
      if (killEntries.length >= KILL_FEED_MAX) {
        const oldest = killEntries.shift();
        oldest.el.remove();
      }

      const el = document.createElement('div');
      el.className = 'kill-entry';
      el.style.borderRightColor = color;

      const nameSpan = document.createElement('span');
      nameSpan.textContent = `Eliminated ${enemyName}`;
      el.appendChild(nameSpan);

      if (isHeadshot) {
        const hsSpan = document.createElement('span');
        hsSpan.className = 'kill-hs';
        hsSpan.textContent = 'HEADSHOT';
        el.appendChild(hsSpan);
      }

      killFeedEl.appendChild(el);
      killEntries.push({ el, age: 0 });
    },

    triggerHitMarker({ isHeadshot = false, killed = false } = {}) {
      hitMarkerTimer = 0.14;
      hitMarkerEl.classList.remove('hidden');
      hitMarkerEl.classList.toggle('crit', isHeadshot || killed);
    },

    spawnDamageNumber(worldPoint, damage, isHeadshot) {
      const slot = dmgPool[dmgCursor];
      dmgCursor = (dmgCursor + 1) % DAMAGE_NUM_POOL_SIZE;

      slot.worldPos.copy(worldPoint);
      slot.worldPos.y += 0.2;
      slot.age = 0;
      slot.active = true;
      slot.el.textContent = isHeadshot ? `${damage}!` : `${damage}`;
      slot.el.classList.toggle('headshot', isHeadshot);
      slot.el.classList.remove('hidden');
    },

    update(dt, { weaponSystem, player, enemyManager, waveManager, scoreSystem, particleSystem, audioManager, navGrid, arena, camera, fps, debugVisible }) {
      // 1. Health bar & crouch indicator (DOM write only on change)
      const isCrouched = player.isCrouched ? player.isCrouched() : false;
      if (isCrouched !== last.crouched) {
        last.crouched = isCrouched;
        crouchIndicatorEl.classList.toggle('hidden', !isCrouched);
      }

      const hp = Math.round(player.getHealth());
      if (hp !== last.hp) {
        last.hp = hp;
        healthValueEl.textContent = String(hp);
        healthFillEl.style.width = `${Math.max(0, Math.min(100, hp))}%`;
        healthPanelEl.classList.toggle('low-health', hp <= 30);
      }

      // 2. Wave & enemies remaining
      if (waveManager) {
        const w = waveManager.getCurrentWave();
        const rem = waveManager.getEnemiesRemaining();
        if (w !== last.wave) {
          last.wave = w;
          waveLabelEl.textContent = `WAVE ${w}`;
        }
        if (rem !== last.enemiesLeft) {
          last.enemiesLeft = rem;
          enemiesLeftEl.textContent = `ENEMIES: ${rem}`;
        }
      }

      // 3. Score, combo, kills
      if (scoreSystem) {
        const s = scoreSystem.getScore();
        const c = scoreSystem.getCombo();
        const k = scoreSystem.getKills();
        if (s !== last.score) {
          last.score = s;
          scoreValueEl.textContent = s.toLocaleString();
        }
        if (c !== last.combo) {
          last.combo = c;
          comboBadgeEl.textContent = `x${c}`;
        }
        if (k !== last.kills) {
          last.kills = k;
          killsValueEl.textContent = `KILLS: ${k}`;
        }
      }

      // 4. Banner & pickup toast timers
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) {
          waveBannerEl.classList.add('hidden');
        }
      }
      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) {
          pickupToastEl.classList.add('hidden');
        }
      }
      if (perfToastTimer > 0) {
        perfToastTimer -= dt;
        if (perfToastTimer <= 0) {
          perfToastEl.classList.add('hidden');
        }
      }
      if (switchPopupTimer > 0) {
        switchPopupTimer -= dt;
        if (switchPopupTimer <= 0) {
          switchPopupEl.classList.add('hidden');
        } else if (switchPopupTimer < 0.35) {
          switchPopupEl.style.opacity = String(switchPopupTimer / 0.35);
        }
      }

      // Lightweight FPS counter (when Show FPS setting is enabled)
      const showFps = settingsStore.get().showFps;
      fpsCounterEl.classList.toggle('hidden', !showFps);
      if (showFps) {
        fpsCounterEl.textContent = `${fps} FPS`;
      }

      // 5. Kill feed fade-out
      for (let i = killEntries.length - 1; i >= 0; i--) {
        const entry = killEntries[i];
        entry.age += dt;
        if (entry.age >= KILL_FEED_DURATION) {
          entry.el.remove();
          killEntries.splice(i, 1);
        } else if (entry.age > KILL_FEED_DURATION - 0.6) {
          entry.el.style.opacity = String((KILL_FEED_DURATION - entry.age) / 0.6);
        }
      }

      // 6. Minimap
      drawMinimap(player, enemyManager, arena);

      // 7. Crosshair & sniper scope (hide dynamic ticks for melee)
      const equipped = weaponSystem.getEquippedWeapon();
      const isMelee = equipped.type === 'melee';
      const spread = weaponSystem.getCurrentSpread();
      const isScoped = weaponSystem.isScoped();
      crosshairEl.classList.toggle('hidden', isScoped);
      scopeOverlay.classList.toggle('hidden', !isScoped);

      crosshairTop.classList.toggle('hidden', isMelee);
      crosshairBottom.classList.toggle('hidden', isMelee);
      crosshairLeft.classList.toggle('hidden', isMelee);
      crosshairRight.classList.toggle('hidden', isMelee);

      if (!isScoped && !isMelee) {
        const gap = Math.max(5, Math.min(48, Math.round(5 + spread * 420)));
        crosshairTop.style.transform = `translate(-50%, ${-gap - 8}px)`;
        crosshairBottom.style.transform = `translate(-50%, ${gap}px)`;
        crosshairLeft.style.transform = `translate(${-gap - 8}px, -50%)`;
        crosshairRight.style.transform = `translate(${gap}px, -50%)`;
      }

      if (hitMarkerTimer > 0) {
        hitMarkerTimer -= dt;
        if (hitMarkerTimer <= 0) {
          hitMarkerEl.classList.add('hidden');
        }
      }

      // 8. Pooled floating damage numbers
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (let i = 0; i < dmgPool.length; i++) {
        const slot = dmgPool[i];
        if (!slot.active) continue;

        slot.age += dt;
        if (slot.age >= DAMAGE_NUM_DURATION) {
          slot.active = false;
          slot.el.classList.add('hidden');
          continue;
        }

        _projVec.copy(slot.worldPos).project(camera);
        if (_projVec.z > 1) {
          slot.el.style.opacity = '0';
          continue;
        }

        const t = slot.age / DAMAGE_NUM_DURATION;
        const screenX = (_projVec.x * 0.5 + 0.5) * w;
        const screenY = (-_projVec.y * 0.5 + 0.5) * h - t * 38;
        slot.el.style.left = `${screenX}px`;
        slot.el.style.top = `${screenY}px`;
        slot.el.style.opacity = String(1 - t);
      }

      // 9. Weapon slot bar, ammo counter & reload bar
      const activeSlot = weaponSystem.getActiveSlot();
      if (activeSlot !== last.activeSlot) {
        last.activeSlot = activeSlot;
        for (let i = 0; i < 3; i++) {
          slotBoxes[i].classList.toggle('active', i + 1 === activeSlot);
        }
      }

      if (equipped.id !== last.weaponId) {
        last.weaponId = equipped.id;
        hudWeaponLabel.textContent = `Playing with: ${equipped.name}`;
        hudWeaponDot.style.background = equipped.color;
        hudWeaponDot.style.boxShadow = `0 0 10px ${equipped.color}`;
        ammoWeaponEl.textContent = isMelee ? 'KNIFE' : equipped.name;
        ammoWeaponEl.style.color = equipped.color;
        reloadBarEl.style.background = equipped.color;
      }

      const ammo = weaponSystem.getAmmo();
      const maxAmmo = weaponSystem.getMaxAmmo();
      const isReloading = weaponSystem.isReloading();
      const reloadPct = isReloading ? Math.round(weaponSystem.getReloadProgress() * 100) : 0;

      if (isMelee) {
        if (last.ammo !== -2) {
          last.ammo = -2;
          last.maxAmmo = -2;
          ammoCurrentEl.textContent = '∞';
          ammoCurrentEl.classList.remove('low-ammo');
          ammoSepEl.classList.add('hidden');
          ammoMaxEl.classList.add('hidden');
        }
      } else {
        ammoSepEl.classList.remove('hidden');
        ammoMaxEl.classList.remove('hidden');
        if (ammo !== last.ammo) {
          last.ammo = ammo;
          ammoCurrentEl.textContent = String(ammo);
          ammoCurrentEl.classList.toggle('low-ammo', ammo <= Math.ceil(maxAmmo * 0.25));
        }
        if (maxAmmo !== last.maxAmmo) {
          last.maxAmmo = maxAmmo;
          ammoMaxEl.textContent = String(maxAmmo);
        }
      }

      reloadBoxEl.classList.toggle('hidden', !isReloading);
      if (isReloading && reloadPct !== last.reloadPct) {
        last.reloadPct = reloadPct;
        reloadBarEl.style.width = `${reloadPct}%`;
      } else if (!isReloading) {
        last.reloadPct = -1;
      }

      // 10. F3 Debug overlay
      if (debugVisible) {
        const pos = player.getPosition();
        const sprintStr = player.isSprinting() ? 'ON' : 'OFF';
        const multStr = weaponSystem.getSpreadMultiplier().toFixed(2);
        const canFireStr = weaponSystem.canFire() ? 'YES' : 'NO';
        debugFpsEl.textContent = `FPS: ${fps}`;
        debugPosEl.textContent = `POS: ${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`;
        debugWeaponEl.textContent =
          `SLOT: ${activeSlot} (${equipped.name}) | SPRINT: ${sprintStr} | SPREADx: ${multStr} | CAN FIRE: ${canFireStr}`;
        const count = enemyManager ? enemyManager.getActiveCount() : 0;
        debugEnemiesEl.textContent = `ENEMIES: ${count} | HP: ${hp}/${player.getMaxHealth()}`;
        const pCount = particleSystem ? particleSystem.getActiveCount() : 0;
        const vCount = audioManager ? audioManager.getActiveVoiceCount() : 0;
        debugPerfEl.textContent = `PARTICLES: ${pCount} | VOICES: ${vCount}`;
        const navCount = navGrid ? navGrid.nodeCount : 0;
        const ffMs = enemyManager ? enemyManager.getFlowFieldComputeMs().toFixed(2) : '0.00';
        const jumping = enemyManager ? enemyManager.getJumpingCount() : 0;
        debugNavEl.textContent = `NAV: ${navCount} nodes | FF: ${ffMs} ms | JUMPING: ${jumping}`;
        if (debugLevelEl && arena) {
          const lvlName = arena.layout ? arena.layout.name : 'Default Arena';
          const pCountLvl = arena.pieceCount || 0;
          const colCount = arena.colliders ? arena.colliders.length : 0;
          debugLevelEl.textContent = `LEVEL: ${lvlName} | PIECES: ${pCountLvl} | COLS: ${colCount} | NAV: ${navCount}`;
        }
        const cAmt = player.getCrouchAmount ? player.getCrouchAmount().toFixed(2) : '0.00';
        const eyeH = player.getEyeHeight ? player.getEyeHeight().toFixed(2) : '1.70';
        const colH = player.getColliderHeight ? player.getColliderHeight().toFixed(2) : '1.85';
        const blocked = player.isBlockedFromStanding && player.isBlockedFromStanding() ? 'YES' : 'NO';
        const spd = player.getCurrentSpeed ? player.getCurrentSpeed().toFixed(2) : '0.00';
        const wMult = player.getWeaponSpeedMultiplier ? player.getWeaponSpeedMultiplier().toFixed(2) : '1.00';
        debugCrouchEl.textContent =
          `SPD: ${spd} (x${wMult}) | CROUCH: ${isCrouched ? 'YES' : 'NO'} (${cAmt}) | EYE: ${eyeH} | H: ${colH} | BLOCKED: ${blocked}`;
      }
    },
  };
}
