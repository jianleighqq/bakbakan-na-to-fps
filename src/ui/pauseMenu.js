import { settingsStore } from '../settings/settingsStore.js';

/**
 * Pause Overlay UI ("CLICK TO RESUME")
 *
 * Built once and shown/hidden on pointer-lock loss. Updates dynamic control
 * descriptions (e.g. Hold vs Toggle crouch) when opened. Clicking anywhere
 * outside the action buttons resumes and re-locks the pointer.
 */
export function createPauseUI({
  container,
  isSettingsOpen,
  onResumeRequest,
  onOpenSettings,
  onReturnToMenu,
  onUiClick,
  onUiHover,
}) {
  container.innerHTML = `
    <div class="t-frame" aria-hidden="true">
      <div class="t-grid"></div>
      <div class="t-scanlines"></div>
      <div class="t-border">
        <span class="t-corner tl"></span>
        <span class="t-corner tr"></span>
        <span class="t-corner bl"></span>
        <span class="t-corner br"></span>
      </div>
      <div class="pause-hud-arc left"></div>
      <div class="pause-hud-arc right"></div>
    </div>

    <div class="t-panel pause-panel" role="dialog" aria-modal="true" aria-label="Game Paused">
      <div class="pause-tag">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2v-5h2v5z"/>
        </svg>
        <span>SIMULATION PAUSED // HUD INTERRUPT</span>
      </div>

      <h2 class="pause-hero-title">CLICK TO RESUME</h2>
      <div class="pause-mouse-hint">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path fill="currentColor" d="M12 2a6 6 0 00-6 6v8a6 6 0 0012 0V8a6 6 0 00-6-6zm-1 2.08V9H8V8a4 4 0 013-3.92zM13 4.08A4 4 0 0116 8v1h-3V4.08zM16 16a4 4 0 01-8 0v-5h8v5z"/>
        </svg>
        <span>Click anywhere to re-lock mouse</span>
      </div>

      <div class="pause-controls-grid">
        <div class="pause-ctrl-card">
          <div class="pause-ctrl-head">
            <span class="pause-ctrl-name">CROUCH</span>
            <span class="pause-ctrl-keys"><kbd class="t-keycap">C</kbd> / <kbd class="t-keycap">Ctrl</kbd></span>
          </div>
          <p id="pause-crouch-desc" class="pause-ctrl-desc">Hold to crouch (better accuracy, slower movement)</p>
        </div>

        <div class="pause-ctrl-card">
          <div class="pause-ctrl-head">
            <span class="pause-ctrl-name">SWITCH WEAPON</span>
            <span class="pause-ctrl-keys"><kbd class="t-keycap">Q / E</kbd> OR <kbd class="t-keycap">1 - 3</kbd></span>
          </div>
          <p class="pause-ctrl-desc">Prev / Next weapon or Primary / Pistol / Knife</p>
        </div>

        <div class="pause-ctrl-card">
          <div class="pause-ctrl-head">
            <span class="pause-ctrl-name">RELOAD</span>
            <span class="pause-ctrl-keys"><kbd class="t-keycap">R</kbd></span>
          </div>
          <p class="pause-ctrl-desc">Repack magazine / reload active weapon</p>
        </div>

        <div class="pause-ctrl-card">
          <div class="pause-ctrl-head">
            <span class="pause-ctrl-name">ADS / STAB</span>
            <span class="pause-ctrl-keys"><kbd class="t-keycap">RMB</kbd></span>
          </div>
          <p class="pause-ctrl-desc">Aim Down Sights (Guns) or Heavy Stab (Knife)</p>
        </div>
      </div>

      <div class="pause-footer-reminder">
        <kbd class="t-keycap">WASD</kbd> Move &nbsp;|&nbsp;
        <kbd class="t-keycap">Shift</kbd> Sprint &nbsp;|&nbsp;
        <kbd class="t-keycap">Space</kbd> Jump &nbsp;|&nbsp;
        <kbd class="t-keycap">Esc</kbd> Pause
      </div>

      <div class="pause-actions-row">
        <button type="button" id="pause-settings-btn" class="t-button t-button-secondary">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.6-.22l-2.39.96a7.04 7.04 0 00-1.62-.94l-.36-2.54a.48.48 0 00-.48-.41h-3.84a.48.48 0 00-.48.41l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 00-.6.22L2.7 8.84a.5.5 0 00.12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.52a.5.5 0 00-.12.64l1.92 3.32c.13.22.39.31.6.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.25.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.09.47 0 .6-.22l1.92-3.32a.5.5 0 00-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1112 8.5a3.5 3.5 0 010 7z"/>
          </svg>
          <span>SETTINGS</span>
        </button>

        <button type="button" id="pause-menu-btn" class="t-button t-button-secondary pause-return-btn">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
          </svg>
          <span>RETURN TO WEAPON MENU</span>
        </button>
      </div>
    </div>
  `;

  const crouchDescEl = container.querySelector('#pause-crouch-desc');
  const settingsBtn = container.querySelector('#pause-settings-btn');
  const menuBtn = container.querySelector('#pause-menu-btn');

  function syncBindingsText() {
    const toggle = settingsStore.get().toggleCrouch;
    crouchDescEl.textContent = toggle
      ? 'Toggle crouch on/off (better accuracy, slower movement)'
      : 'Hold to crouch (better accuracy, slower movement)';
  }

  settingsStore.onChange(() => {
    if (!container.classList.contains('hidden')) {
      syncBindingsText();
    }
  });

  container.addEventListener('click', (event) => {
    if (settingsBtn.contains(event.target) || menuBtn.contains(event.target)) return;
    if (isSettingsOpen && isSettingsOpen()) return;
    if (onResumeRequest) onResumeRequest();
  });

  settingsBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (onUiClick) onUiClick();
    if (onOpenSettings) onOpenSettings();
  });

  menuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (onUiClick) onUiClick();
    if (onReturnToMenu) onReturnToMenu();
  });

  for (const btn of [settingsBtn, menuBtn]) {
    btn.addEventListener('mouseenter', () => {
      if (onUiHover) onUiHover();
    });
  }

  return {
    show() {
      syncBindingsText();
      container.classList.remove('hidden');
    },
    hide() {
      container.classList.add('hidden');
    },
  };
}
