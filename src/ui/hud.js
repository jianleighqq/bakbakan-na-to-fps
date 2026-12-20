import * as THREE from 'three';

const DAMAGE_NUM_POOL_SIZE = 16;
const DAMAGE_NUM_DURATION = 0.65;

/**
 * In-Game HUD Manager
 *
 * Updates the dynamic center crosshair, hit marker, pooled floating damage
 * numbers, sniper scope overlay, bottom-right ammo & reload bar, and F3 debug.
 */
export function createHudUI() {
  const hudOverlay = document.getElementById('hud-overlay');
  const hudWeaponLabel = document.getElementById('hud-weapon-label');
  const hudWeaponDot = document.getElementById('hud-weapon-dot');

  const crosshairEl = document.getElementById('crosshair');
  const crosshairTop = document.getElementById('crosshair-top');
  const crosshairBottom = document.getElementById('crosshair-bottom');
  const crosshairLeft = document.getElementById('crosshair-left');
  const crosshairRight = document.getElementById('crosshair-right');
  const hitMarkerEl = document.getElementById('hit-marker');

  const damageLayerEl = document.getElementById('damage-numbers-layer');
  const scopeOverlay = document.getElementById('scope-overlay');

  const ammoHudEl = document.getElementById('ammo-hud');
  const ammoCurrentEl = document.getElementById('ammo-current');
  const ammoMaxEl = document.getElementById('ammo-max');
  const ammoWeaponEl = document.getElementById('ammo-weapon-name');
  const reloadBoxEl = document.getElementById('reload-indicator');
  const reloadBarEl = document.getElementById('reload-progress-fill');

  const debugOverlay = document.getElementById('debug-overlay');
  const debugFpsEl = document.getElementById('debug-fps');
  const debugPosEl = document.getElementById('debug-pos');
  const debugWeaponEl = document.getElementById('debug-weapon');
  const debugEnemiesEl = document.getElementById('debug-enemies');

  let hitMarkerTimer = 0;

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

  return {
    show(weapon) {
      hudWeaponLabel.textContent = `Playing with: ${weapon.name}`;
      hudWeaponDot.style.background = weapon.color;
      hudWeaponDot.style.boxShadow = `0 0 10px ${weapon.color}`;

      ammoWeaponEl.textContent = weapon.name;
      ammoWeaponEl.style.color = weapon.color;
      reloadBarEl.style.background = weapon.color;

      hudOverlay.classList.remove('hidden');
      ammoHudEl.classList.remove('hidden');
      crosshairEl.classList.remove('hidden');
      scopeOverlay.classList.add('hidden');
      hitMarkerEl.classList.add('hidden');
      clearFloatingNumbers();
    },

    hide() {
      hudOverlay.classList.add('hidden');
      ammoHudEl.classList.add('hidden');
      crosshairEl.classList.add('hidden');
      scopeOverlay.classList.add('hidden');
      debugOverlay.classList.add('hidden');
      hitMarkerEl.classList.add('hidden');
      clearFloatingNumbers();
    },

    setDebugVisible(visible) {
      debugOverlay.classList.toggle('hidden', !visible);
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

    update(dt, { weaponSystem, player, enemyManager, camera, fps, debugVisible }) {
      const spread = weaponSystem.getCurrentSpread();
      const isScoped = weaponSystem.isScoped();
      const isReloading = weaponSystem.isReloading();
      const reloadProgress = weaponSystem.getReloadProgress();
      const ammo = weaponSystem.getAmmo();
      const maxAmmo = weaponSystem.getMaxAmmo();

      // Dynamic crosshair & sniper scope
      crosshairEl.classList.toggle('hidden', isScoped);
      scopeOverlay.classList.toggle('hidden', !isScoped);

      if (!isScoped) {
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

      // Update pooled floating damage numbers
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

      // Ammo counter & reload bar
      ammoCurrentEl.textContent = String(ammo);
      ammoMaxEl.textContent = String(maxAmmo);
      ammoCurrentEl.classList.toggle('low-ammo', ammo <= Math.ceil(maxAmmo * 0.25));

      reloadBoxEl.classList.toggle('hidden', !isReloading);
      if (isReloading) {
        reloadBarEl.style.width = `${Math.round(reloadProgress * 100)}%`;
      }

      // F3 Debug overlay
      if (debugVisible) {
        const pos = player.getPosition();
        debugFpsEl.textContent = `FPS: ${fps}`;
        debugPosEl.textContent = `POS: ${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`;
        debugWeaponEl.textContent =
          `AMMO: ${ammo}/${maxAmmo} | SPREAD: ${spread.toFixed(3)} | ${weaponSystem.getFireState()}`;
        const count = enemyManager ? enemyManager.getActiveCount() : 0;
        const hp = Math.round(player.getHealth());
        debugEnemiesEl.textContent = `ENEMIES: ${count} | HP: ${hp}/${player.getMaxHealth()}`;
      }
    },
  };
}
