/**
 * In-Game HUD Manager
 *
 * Updates the dynamic center crosshair, sniper scope overlay, bottom-right
 * ammo & reload progress bar, top-left weapon badge, and F3 debug readout.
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
    },

    hide() {
      hudOverlay.classList.add('hidden');
      ammoHudEl.classList.add('hidden');
      crosshairEl.classList.add('hidden');
      scopeOverlay.classList.add('hidden');
      debugOverlay.classList.add('hidden');
    },

    setDebugVisible(visible) {
      debugOverlay.classList.toggle('hidden', !visible);
    },

    update({ weaponSystem, player, fps, debugVisible }) {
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
      }
    },
  };
}
