import { loadBestRecords } from '../game/score.js';

/**
 * Weapon Select Menu UI
 *
 * Builds the sci-fi loadout overlay on top of the canvas, renders a card for
 * each weapon in `weapons`, and notifies `onStart(selectedWeapon)` when the
 * player clicks "START GAME".
 */

/**
 * Clamp a percentage between 0 and 100 for stat bar widths.
 * @param {number} value
 * @returns {number}
 */
function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Convert a weapon's raw stats into 0-100 display percentages and labels.
 * @param {object} weapon
 * @returns {Array<{ label: string, displayValue: string, percent: number }>}
 */
function buildStatRows(weapon) {
  const totalDamage = weapon.damage * weapon.pellets;
  const damageLabel =
    weapon.pellets > 1 ? `${weapon.damage} x ${weapon.pellets}` : `${weapon.damage}`;

  // Normalize spread (0.002 -> ~98% accuracy, 0.09 -> ~10% accuracy)
  const accuracyPercent = clampPercent((1 - Math.min(weapon.spread, 0.1) / 0.1) * 100);

  return [
    {
      label: 'Damage',
      displayValue: damageLabel,
      percent: clampPercent((totalDamage / 112) * 100),
    },
    {
      label: 'Fire Rate',
      displayValue: `${weapon.fireRate}/s`,
      percent: clampPercent((weapon.fireRate / 10) * 100),
    },
    {
      label: 'Magazine',
      displayValue: `${weapon.magazineSize}`,
      percent: clampPercent((weapon.magazineSize / 30) * 100),
    },
    {
      label: 'Accuracy',
      displayValue: `${accuracyPercent}%`,
      percent: accuracyPercent,
    },
  ];
}

/**
 * Create and mount the weapon selection overlay.
 *
 * @param {object} options
 * @param {HTMLElement} options.container - Root overlay element
 * @param {Array<object>} options.weapons - Array of weapon definitions
 * @param {string} [options.initialWeaponId] - Default selected weapon id
 * @param {(weapon: object) => void} options.onStart - Callback when START GAME is clicked
 */
export function createWeaponSelectUI({
  container,
  weapons,
  initialWeaponId,
  onStart,
  onOpenSettings,
  onUiClick,
  onUiHover,
}) {
  let selectedWeapon =
    weapons.find((w) => w.id === initialWeaponId) || weapons[0];

  container.innerHTML = `
    <div class="menu-container">
      <header class="menu-header">
        <span class="menu-eyebrow">Loadout Terminal</span>
        <h1 class="menu-title">BakbakanNaTo FPS</h1>
        <p class="menu-subtitle">
          Choose your primary weapon (Slot 1). <strong>Pistol (Slot 2)</strong> and <strong>Knife (Slot 3)</strong> are always in your loadout.
        </p>
        <p class="menu-controls-note">
          <code>C / Ctrl</code> Crouch (better accuracy, slower) &nbsp;|&nbsp;
          <code>Q / E</code> Prev / Next Weapon &nbsp;|&nbsp;
          <code>1 / 2 / 3</code> Primary / Pistol / Knife &nbsp;|&nbsp;
          <code>RMB</code> ADS (Guns) or Heavy Stab (Knife)
        </p>
      </header>

      <div class="weapon-grid" role="radiogroup" aria-label="Select Weapon"></div>

      <footer class="menu-footer">
        <div class="selected-summary">
          Equipped: <strong id="selected-weapon-name"></strong>
        </div>
        <div id="menu-records" class="menu-records"></div>
        <div class="menu-actions">
          <div id="preload-status" class="preload-status">
            <span id="preload-text" class="preload-text">Loading models...</span>
            <div class="preload-track">
              <div id="preload-bar" class="preload-bar"></div>
            </div>
          </div>
          <button type="button" id="menu-settings-btn" class="pause-menu-btn">
            Settings
          </button>
          <button type="button" id="start-game-btn" class="start-button" disabled>
            Loading...
          </button>
        </div>
      </footer>
    </div>
  `;

  const gridEl = container.querySelector('.weapon-grid');
  const selectedNameEl = container.querySelector('#selected-weapon-name');
  const recordsEl = container.querySelector('#menu-records');
  const startBtn = container.querySelector('#start-game-btn');
  const settingsBtn = container.querySelector('#menu-settings-btn');
  const preloadStatusEl = container.querySelector('#preload-status');
  const preloadTextEl = container.querySelector('#preload-text');
  const preloadBarEl = container.querySelector('#preload-bar');

  function refreshRecords() {
    const { highScore, bestWave } = loadBestRecords();
    recordsEl.innerHTML =
      `High Score: <strong>${highScore.toLocaleString()}</strong> &nbsp;|&nbsp; Best Wave: <strong>${bestWave}</strong>`;
  }

  /** @type {Map<string, HTMLButtonElement>} */
  const cardButtons = new Map();

  function updateSelectionUI() {
    selectedNameEl.textContent = selectedWeapon.name;
    selectedNameEl.style.color = selectedWeapon.color;

    for (const [id, btn] of cardButtons.entries()) {
      const isSelected = id === selectedWeapon.id;
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-checked', String(isSelected));
    }
  }

  for (const weapon of weapons) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'weapon-card';
    card.setAttribute('role', 'radio');
    card.style.setProperty('--weapon-color', weapon.color);

    const statsHtml = buildStatRows(weapon)
      .map(
        (stat) => `
          <div class="stat-row">
            <div class="stat-label-row">
              <span>${stat.label}</span>
              <span class="stat-value">${stat.displayValue}</span>
            </div>
            <div class="stat-track">
              <div class="stat-fill" style="width: ${stat.percent}%"></div>
            </div>
          </div>
        `
      )
      .join('');

    card.innerHTML = `
      <div class="weapon-card-top">
        <h2 class="weapon-name">${weapon.name}</h2>
        <span class="weapon-tag">${weapon.automatic ? 'AUTO' : 'SEMI'}</span>
      </div>
      <div class="weapon-preview-slot hidden">
        <img class="weapon-preview-img" alt="${weapon.name} preview" />
      </div>
      <p class="weapon-desc">${weapon.description}</p>
      <div class="weapon-stats">${statsHtml}</div>
    `;

    card.addEventListener('click', () => {
      if (onUiClick) onUiClick();
      selectedWeapon = weapon;
      updateSelectionUI();
    });
    card.addEventListener('mouseenter', () => {
      if (onUiHover) onUiHover();
    });

    cardButtons.set(weapon.id, card);
    gridEl.appendChild(card);
  }

  startBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    onStart(selectedWeapon);
  });
  startBtn.addEventListener('mouseenter', () => {
    if (onUiHover) onUiHover();
  });

  settingsBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    if (onOpenSettings) onOpenSettings();
  });
  settingsBtn.addEventListener('mouseenter', () => {
    if (onUiHover) onUiHover();
  });

  updateSelectionUI();
  refreshRecords();

  return {
    show() {
      refreshRecords();
      container.classList.remove('hidden');
    },
    hide() {
      container.classList.add('hidden');
    },
    getSelectedWeapon() {
      return selectedWeapon;
    },
    setLoadingProgress(progress, loaded, total) {
      const pct = Math.round(progress * 100);
      preloadBarEl.style.width = `${pct}%`;
      preloadTextEl.textContent = `Loading models (${loaded}/${total})...`;
      if (progress >= 1) {
        preloadStatusEl.classList.add('hidden');
        startBtn.disabled = false;
        startBtn.textContent = 'START GAME';
      }
    },
    setPreviewImages(previewMap) {
      for (const [id, dataUrl] of previewMap.entries()) {
        const btn = cardButtons.get(id);
        if (!btn) continue;
        const slot = btn.querySelector('.weapon-preview-slot');
        const img = btn.querySelector('.weapon-preview-img');
        if (slot && img && dataUrl) {
          img.src = dataUrl;
          slot.classList.remove('hidden');
        }
      }
    },
  };
}
