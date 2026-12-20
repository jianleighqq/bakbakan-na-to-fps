import { settingsStore } from '../settings/settingsStore.js';

/**
 * Settings Menu UI
 *
 * Accessible from both the main weapon menu and the pause overlay.
 * Applies all changes live and persists them via `settingsStore`.
 */
export function createSettingsUI({ container, onClose, onUiClick, onUiHover }) {
  container.innerHTML = `
    <div class="settings-card" role="dialog" aria-modal="true" aria-label="Settings">
      <header class="settings-header">
        <div>
          <span class="menu-eyebrow">System Configuration</span>
          <h2 class="settings-title">Settings</h2>
        </div>
        <button type="button" id="settings-close-btn" class="pause-menu-btn">Close</button>
      </header>

      <div class="settings-grid">
        <!-- Audio -->
        <section class="settings-section">
          <h3 class="settings-section-title">Audio</h3>
          <label class="setting-row">
            <span>Master Volume <strong id="val-master">80%</strong></span>
            <input type="range" id="set-master" min="0" max="1" step="0.01" />
          </label>
          <label class="setting-row">
            <span>SFX Volume <strong id="val-sfx">85%</strong></span>
            <input type="range" id="set-sfx" min="0" max="1" step="0.01" />
          </label>
          <label class="setting-row">
            <span>Music Volume <strong id="val-music">45%</strong></span>
            <input type="range" id="set-music" min="0" max="1" step="0.01" />
          </label>
        </section>

        <!-- Controls -->
        <section class="settings-section">
          <h3 class="settings-section-title">Controls</h3>
          <label class="setting-row">
            <span>Mouse Sensitivity <strong id="val-sens">1.00</strong></span>
            <input type="range" id="set-sens" min="0.2" max="3.0" step="0.05" />
          </label>
          <label class="setting-row">
            <span>ADS Sensitivity <strong id="val-ads">0.55</strong></span>
            <input type="range" id="set-ads" min="0.15" max="1.0" step="0.05" />
          </label>
          <label class="setting-row">
            <span>Field of View <strong id="val-fov">75°</strong></span>
            <input type="range" id="set-fov" min="60" max="110" step="1" />
          </label>
          <label class="setting-check">
            <input type="checkbox" id="set-invert-y" />
            <span>Invert Y-Axis</span>
          </label>
          <label class="setting-check">
            <input type="checkbox" id="set-toggle-crouch" />
            <span>Toggle Crouch</span>
          </label>
          <label class="setting-check">
            <input type="checkbox" id="set-scroll-switch" />
            <span>Mouse Wheel Switches Weapons</span>
          </label>
        </section>

        <!-- Graphics & HUD -->
        <section class="settings-section">
          <h3 class="settings-section-title">Graphics &amp; HUD</h3>
          <label class="setting-row">
            <span>Quality Preset</span>
            <select id="set-preset">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          <label class="setting-row">
            <span>Particle Density</span>
            <select id="set-particles">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label class="setting-row">
            <span>Screen Shake</span>
            <select id="set-shake">
              <option value="off">Off</option>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </label>
          <label class="setting-row">
            <span>Crosshair Color</span>
            <select id="set-crosshair">
              <option value="#f8fafc">White</option>
              <option value="#38bdf8">Cyan</option>
              <option value="#4ade80">Green</option>
              <option value="#facc15">Yellow</option>
              <option value="#ef4444">Red</option>
            </select>
          </label>
          <div class="setting-checks-row">
            <label class="setting-check">
              <input type="checkbox" id="set-post" />
              <span>Post-Processing</span>
            </label>
            <label class="setting-check">
              <input type="checkbox" id="set-shadows" />
              <span>Shadows</span>
            </label>
            <label class="setting-check">
              <input type="checkbox" id="set-fps" />
              <span>Show FPS</span>
            </label>
          </div>
        </section>
      </div>

      <footer class="settings-footer">
        <button type="button" id="settings-reset-btn" class="pause-menu-btn">
          Reset to Defaults
        </button>
        <button type="button" id="settings-done-btn" class="start-button">
          Done
        </button>
      </footer>
    </div>
  `;

  const elMaster = container.querySelector('#set-master');
  const elSfx = container.querySelector('#set-sfx');
  const elMusic = container.querySelector('#set-music');
  const elSens = container.querySelector('#set-sens');
  const elAds = container.querySelector('#set-ads');
  const elFov = container.querySelector('#set-fov');
  const elInvertY = container.querySelector('#set-invert-y');
  const elToggleCrouch = container.querySelector('#set-toggle-crouch');
  const elScrollSwitch = container.querySelector('#set-scroll-switch');
  const elPreset = container.querySelector('#set-preset');
  const elParticles = container.querySelector('#set-particles');
  const elShake = container.querySelector('#set-shake');
  const elCrosshair = container.querySelector('#set-crosshair');
  const elPost = container.querySelector('#set-post');
  const elShadows = container.querySelector('#set-shadows');
  const elFps = container.querySelector('#set-fps');

  const valMaster = container.querySelector('#val-master');
  const valSfx = container.querySelector('#val-sfx');
  const valMusic = container.querySelector('#val-music');
  const valSens = container.querySelector('#val-sens');
  const valAds = container.querySelector('#val-ads');
  const valFov = container.querySelector('#val-fov');

  const closeBtn = container.querySelector('#settings-close-btn');
  const doneBtn = container.querySelector('#settings-done-btn');
  const resetBtn = container.querySelector('#settings-reset-btn');

  function syncFromStore(s) {
    elMaster.value = s.masterVolume;
    valMaster.textContent = `${Math.round(s.masterVolume * 100)}%`;

    elSfx.value = s.sfxVolume;
    valSfx.textContent = `${Math.round(s.sfxVolume * 100)}%`;

    elMusic.value = s.musicVolume;
    valMusic.textContent = `${Math.round(s.musicVolume * 100)}%`;

    elSens.value = s.mouseSensitivity;
    valSens.textContent = s.mouseSensitivity.toFixed(2);

    elAds.value = s.adsSensitivity;
    valAds.textContent = s.adsSensitivity.toFixed(2);

    elFov.value = s.fov;
    valFov.textContent = `${Math.round(s.fov)}°`;

    elInvertY.checked = s.invertY;
    elToggleCrouch.checked = s.toggleCrouch;
    elScrollSwitch.checked = s.scrollSwitchWeapons;
    elPreset.value = s.qualityPreset;
    elParticles.value = s.particleDensity;
    elShake.value = s.screenShake;
    elCrosshair.value = s.crosshairColor;
    elPost.checked = s.postProcessing;
    elShadows.checked = s.shadows;
    elFps.checked = s.showFps;
  }

  settingsStore.onChange(syncFromStore);
  syncFromStore(settingsStore.get());

  // Wire live input listeners
  elMaster.addEventListener('input', () => settingsStore.set({ masterVolume: Number(elMaster.value) }));
  elSfx.addEventListener('input', () => settingsStore.set({ sfxVolume: Number(elSfx.value) }));
  elMusic.addEventListener('input', () => settingsStore.set({ musicVolume: Number(elMusic.value) }));
  elSens.addEventListener('input', () => settingsStore.set({ mouseSensitivity: Number(elSens.value) }));
  elAds.addEventListener('input', () => settingsStore.set({ adsSensitivity: Number(elAds.value) }));
  elFov.addEventListener('input', () => settingsStore.set({ fov: Number(elFov.value) }));
  elInvertY.addEventListener('change', () => settingsStore.set({ invertY: elInvertY.checked }));
  elToggleCrouch.addEventListener('change', () =>
    settingsStore.set({ toggleCrouch: elToggleCrouch.checked })
  );
  elScrollSwitch.addEventListener('change', () =>
    settingsStore.set({ scrollSwitchWeapons: elScrollSwitch.checked })
  );
  elShake.addEventListener('change', () => settingsStore.set({ screenShake: elShake.value }));
  elCrosshair.addEventListener('change', () => settingsStore.set({ crosshairColor: elCrosshair.value }));
  elFps.addEventListener('change', () => settingsStore.set({ showFps: elFps.checked }));

  elPreset.addEventListener('change', () => {
    if (elPreset.value !== 'custom') {
      settingsStore.applyPreset(elPreset.value);
    }
  });

  elParticles.addEventListener('change', () => {
    settingsStore.set({ qualityPreset: 'custom', particleDensity: elParticles.value });
  });
  elPost.addEventListener('change', () => {
    settingsStore.set({ qualityPreset: 'custom', postProcessing: elPost.checked });
  });
  elShadows.addEventListener('change', () => {
    settingsStore.set({ qualityPreset: 'custom', shadows: elShadows.checked });
  });

  function close() {
    if (onUiClick) onUiClick();
    container.classList.add('hidden');
    if (onClose) onClose();
  }

  closeBtn.addEventListener('click', close);
  doneBtn.addEventListener('click', close);
  resetBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    settingsStore.reset();
  });

  for (const btn of [closeBtn, doneBtn, resetBtn]) {
    btn.addEventListener('mouseenter', () => {
      if (onUiHover) onUiHover();
    });
  }

  return {
    open() {
      syncFromStore(settingsStore.get());
      container.classList.remove('hidden');
    },
    close() {
      container.classList.add('hidden');
    },
    isOpen() {
      return !container.classList.contains('hidden');
    },
  };
}
