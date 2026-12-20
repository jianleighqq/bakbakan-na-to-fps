import { loadBestRecords } from '../game/score.js';
import { createMenuPreview3D } from './menuPreview3D.js';
import { getAllLevels, getSelectedLevelId, setSelectedLevelId } from '../levels/index.js';

const GAME_TITLE = 'BAKBAKAN NA TO FPS';

// Stat bar normalization constants
const MAX_DAMAGE_BAR = 112;
const MAX_FIRE_RATE_BAR = 10;
const MAX_MAGAZINE_BAR = 30;
const CARD_SEGMENTS = 10;
const DETAIL_SEGMENTS = 20;

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function computeWeaponMetrics(weapon) {
  const totalDamage = weapon.damage * weapon.pellets;
  const dmgCardVal =
    weapon.pellets > 1 ? `${weapon.damage} x ${weapon.pellets}` : `${weapon.damage}`;
  const accuracyPercent = clampPercent((1 - Math.min(weapon.spread, 0.1) / 0.1) * 100);

  return {
    dmgCardVal,
    dmgDetailVal: `${totalDamage} / ${MAX_DAMAGE_BAR}`,
    dmgPct: clampPercent((totalDamage / MAX_DAMAGE_BAR) * 100),
    rofCardVal: `${weapon.fireRate}/s`,
    rofDetailVal: `${weapon.fireRate} / S`,
    rofPct: clampPercent((weapon.fireRate / MAX_FIRE_RATE_BAR) * 100),
    magCardVal: `${weapon.magazineSize}`,
    magDetailVal: `${weapon.magazineSize} RDS`,
    magPct: clampPercent((weapon.magazineSize / MAX_MAGAZINE_BAR) * 100),
    accVal: `${accuracyPercent}%`,
    accPct: accuracyPercent,
  };
}

function buildSegmentsHtml(count, filledCount, staggered = false) {
  let html = '';
  for (let i = 0; i < count; i++) {
    const filled = i < filledCount ? ' filled' : '';
    const delayStyle = staggered ? ` style="transition-delay: ${i * 18}ms"` : '';
    html += `<span class="seg${filled}"${delayStyle}></span>`;
  }
  return html;
}

/**
 * Loadout Terminal (Weapon Select Screen)
 */
export function createWeaponSelectUI({
  container,
  weapons,
  pistolWeapon,
  knifeWeapon,
  initialWeaponId,
  onStart,
  onOpenSettings,
  onOpenEditor,
  onUiClick,
  onUiHover,
  isSettingsOpen,
}) {
  let selectedWeapon =
    weapons.find((w) => w.id === initialWeaponId) || weapons[0];
  let modelsReady = false;
  let previewImages = new Map();
  let preview3D = null;

  container.innerHTML = `
    <div class="terminal-backdrop" aria-hidden="true">
      <div class="terminal-grid"></div>
      <div class="terminal-scanlines"></div>
      <div class="hud-frame">
        <span class="frame-corner tl"></span>
        <span class="frame-corner tr"></span>
        <span class="frame-corner bl"></span>
        <span class="frame-corner br"></span>
      </div>
    </div>

    <div class="terminal-shell">
      <!-- Top Row: Title + Combat Record -->
      <header class="terminal-topbar">
        <div class="terminal-brand">
          <div class="brand-eyebrow-row">
            <svg class="brand-chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M4 17l8-10 8 10h-3.5L12 11.2 7.5 17H4zm4.5 3l3.5-4.4L15.5 20h-7z"/>
            </svg>
            <span class="brand-eyebrow">LOADOUT TERMINAL // ARMORY</span>
          </div>
          <div class="brand-title-row">
            <h1 class="brand-title">${GAME_TITLE}</h1>
            <span class="brand-title-line" aria-hidden="true"></span>
          </div>
          <p class="brand-subtitle">
            CHOOSE YOUR PRIMARY WEAPON (SLOT 1). PISTOL (SLOT 2) &amp; KNIFE (SLOT 3) ARE ALWAYS EQUIPPED.
          </p>
        </div>

        <aside class="combat-record-panel" aria-label="Combat Record">
          <div class="record-header">
            <svg class="record-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path fill="currentColor" d="M5 12l7-7 7 7-2.2 2.2L12 9.4l-4.8 4.8L5 12zm0 5l7-7 7 7-2.2 2.2L12 14.4l-4.8 4.8L5 17z"/>
            </svg>
            <span>COMBAT RECORD //</span>
          </div>
          <div id="menu-records" class="record-values">HIGH SCORE: -- &nbsp;|&nbsp; BEST WAVE: --</div>
        </aside>
      </header>

      <!-- Main 2-Column Body -->
      <main class="terminal-main">
        <!-- Left Column: 3 Primary Weapon Cards -->
        <section class="terminal-left" role="radiogroup" aria-label="Select Primary Weapon"></section>

        <!-- Right Column: Live 3D Preview + Detailed Stats + Locked Sidearms -->
        <section id="terminal-right" class="terminal-right">
          <div class="slot-header-strip">
            <span id="slot-header-text">SLOT 01 // PRIMARY WEAPON</span>
            <span id="slot-mode-badge" class="slot-mode-badge">AUTO</span>
          </div>

          <div class="preview-stage">
            <canvas id="menu-preview-canvas" class="menu-preview-canvas"></canvas>
            <div id="menu-preview-callouts" class="menu-preview-callouts" aria-hidden="true"></div>
            <div class="preview-drag-hint">DRAG TO ROTATE</div>
          </div>

          <div id="detail-stats-panel" class="detail-stats-panel"></div>

          <div class="sidearms-row">
            <div class="sidearm-card" data-sidearm="pistol">
              <div class="sidearm-top">
                <span class="sidearm-slot">SLOT 02 // PISTOL</span>
                <span class="sidearm-lock">LOCKED IN</span>
              </div>
              <div class="sidearm-body">
                <div class="sidearm-thumb-wrap">
                  <img id="sidearm-img-pistol" class="sidearm-thumb hidden" alt="Pistol" />
                </div>
                <div class="sidearm-meta">
                  <strong>PISTOL</strong>
                  <span>SEMI-AUTO SIDEARM</span>
                </div>
              </div>
            </div>

            <div class="sidearm-card" data-sidearm="knife">
              <div class="sidearm-top">
                <span class="sidearm-slot">SLOT 03 // KNIFE</span>
                <span class="sidearm-lock">LOCKED IN</span>
              </div>
              <div class="sidearm-body">
                <div class="sidearm-thumb-wrap">
                  <img id="sidearm-img-knife" class="sidearm-thumb hidden" alt="Combat Knife" />
                </div>
                <div class="sidearm-meta">
                  <strong>KARAMBIT</strong>
                  <span>MELEE / HEAVY STAB</span>
                </div>
              </div>
            </div>
          </div>
          <div class="loadout-note">Pistol (Slot 2) and Knife (Slot 3) are always in your loadout.</div>
        </section>
      </main>

      <!-- Bottom Bar: Controls + Settings + Start -->
      <footer class="terminal-footer">
        <div class="controls-bar">
          <div class="controls-row">
            <span><kbd>C / Ctrl</kbd> CROUCH (better accuracy, slower)</span>
            <span><kbd>Q / E</kbd> PREV/NEXT WEAPON</span>
            <span><kbd>1 / 2 / 3</kbd> PRIMARY/PISTOL/KNIFE</span>
            <span><kbd>RMB</kbd> ADS (GUNS) / HEAVY STAB (KNIFE)</span>
          </div>
          <div class="controls-row subtle">
            <span><kbd>WASD</kbd> Move</span>
            <span><kbd>Shift</kbd> Sprint</span>
            <span><kbd>Space</kbd> Jump</span>
            <span><kbd>R</kbd> Reload</span>
            <span><kbd>Esc</kbd> Pause</span>
          </div>
        </div>

        <div class="terminal-actions">
          <div id="preload-status" class="preload-status">
            <span id="preload-text" class="preload-text">Loading models...</span>
            <div class="preload-track">
              <div id="preload-bar" class="preload-bar"></div>
            </div>
          </div>

          <div id="level-select-wrap" class="level-select-wrap hidden">
            <span class="level-select-label">ARENA</span>
            <select id="menu-level-select" class="terminal-level-select" aria-label="Select Arena"></select>
          </div>

          <button type="button" id="menu-editor-btn" class="terminal-settings-btn">
            <span>ARENA EDITOR</span>
            <kbd>F5</kbd>
          </button>

          <button type="button" id="menu-settings-btn" class="terminal-settings-btn">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.6-.22l-2.39.96a7.04 7.04 0 00-1.62-.94l-.36-2.54a.48.48 0 00-.48-.41h-3.84a.48.48 0 00-.48.41l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 00-.6.22L2.7 8.84a.5.5 0 00.12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.52a.5.5 0 00-.12.64l1.92 3.32c.13.22.39.31.6.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.25.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.09.47 0 .6-.22l1.92-3.32a.5.5 0 00-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1112 8.5a3.5 3.5 0 010 7z"/>
            </svg>
            <span>SETTINGS</span>
          </button>

          <button type="button" id="start-game-btn" class="terminal-start-btn" disabled>
            <span class="start-label">LOADING...</span>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path fill="currentColor" d="M6.4 18L12.4 12 6.4 6l1.4-1.4 7.4 7.4-7.4 7.4L6.4 18zm6 0l6-6-6-6 1.4-1.4 7.4 7.4-7.4 7.4L12.4 18z"/>
            </svg>
          </button>
        </div>
      </footer>
    </div>
  `;

  const leftCol = container.querySelector('.terminal-left');
  const rightCol = container.querySelector('#terminal-right');
  const slotHeaderText = container.querySelector('#slot-header-text');
  const slotModeBadge = container.querySelector('#slot-mode-badge');
  const detailStatsPanel = container.querySelector('#detail-stats-panel');
  const previewCanvas = container.querySelector('#menu-preview-canvas');
  const calloutsLayer = container.querySelector('#menu-preview-callouts');
  const recordsEl = container.querySelector('#menu-records');
  const levelSelectWrapEl = container.querySelector('#level-select-wrap');
  const levelSelectEl = container.querySelector('#menu-level-select');
  const editorBtn = container.querySelector('#menu-editor-btn');
  const settingsBtn = container.querySelector('#menu-settings-btn');
  const startBtn = container.querySelector('#start-game-btn');
  const startLabel = startBtn.querySelector('.start-label');
  const preloadStatusEl = container.querySelector('#preload-status');
  const preloadTextEl = container.querySelector('#preload-text');
  const preloadBarEl = container.querySelector('#preload-bar');
  const pistolImgEl = container.querySelector('#sidearm-img-pistol');
  const knifeImgEl = container.querySelector('#sidearm-img-knife');

  const cardButtons = new Map();

  function refreshLevels() {
    const levels = getAllLevels();
    if (levels.length <= 1) {
      levelSelectWrapEl.classList.add('hidden');
      return;
    }
    levelSelectWrapEl.classList.remove('hidden');
    const selectedId = getSelectedLevelId();
    levelSelectEl.innerHTML = '';
    for (const lvl of levels) {
      const opt = document.createElement('option');
      opt.value = lvl.id;
      opt.textContent = lvl.isCustom ? `${lvl.name} (Custom)` : lvl.name;
      if (lvl.id === selectedId) opt.selected = true;
      levelSelectEl.appendChild(opt);
    }
  }

  function refreshRecords() {
    const { highScore, bestWave } = loadBestRecords();
    const hsStr = highScore > 0 ? highScore.toLocaleString() : '--';
    const bwStr = bestWave > 0 ? bestWave.toLocaleString() : '--';
    recordsEl.innerHTML = `HIGH SCORE: <strong>${hsStr}</strong> &nbsp;|&nbsp; BEST WAVE: <strong>${bwStr}</strong>`;
  }

  function ensurePreview3D() {
    if (!preview3D && !container.classList.contains('hidden')) {
      preview3D = createMenuPreview3D({
        canvas: previewCanvas,
        calloutsLayer,
      });
      preview3D.setWeapon(selectedWeapon);
    }
  }

  function disposePreview3D() {
    if (preview3D) {
      preview3D.dispose();
      preview3D = null;
    }
  }

  function renderDetailStats(weapon) {
    const m = computeWeaponMetrics(weapon);
    const rows = [
      { label: 'DAMAGE', val: m.dmgDetailVal, pct: m.dmgPct },
      { label: 'FIRE RATE', val: m.rofDetailVal, pct: m.rofPct },
      { label: 'MAGAZINE', val: m.magDetailVal, pct: m.magPct },
      { label: 'ACCURACY', val: m.accVal, pct: m.accPct },
    ];

    // Clear and rebuild for staggered fill transition on weapon change
    detailStatsPanel.innerHTML = rows
      .map((r) => {
        const filled = Math.round((r.pct / 100) * DETAIL_SEGMENTS);
        return `
          <div class="detail-stat-row">
            <span class="detail-stat-label">${r.label}</span>
            <div class="detail-seg-track">${buildSegmentsHtml(DETAIL_SEGMENTS, 0, true)}</div>
            <span class="detail-stat-val">${r.val}</span>
          </div>
        `;
      })
      .join('');

    requestAnimationFrame(() => {
      const tracks = detailStatsPanel.querySelectorAll('.detail-seg-track');
      rows.forEach((r, idx) => {
        const filled = Math.round((r.pct / 100) * DETAIL_SEGMENTS);
        const segs = tracks[idx]?.querySelectorAll('.seg') || [];
        segs.forEach((s, i) => {
          if (i < filled) s.classList.add('filled');
        });
      });
    });
  }

  function selectWeapon(weapon, playSound = true) {
    if (!weapon) return;
    if (playSound && selectedWeapon.id !== weapon.id && onUiClick) {
      onUiClick();
    }
    selectedWeapon = weapon;

    // Tint right panel to selected weapon color
    rightCol.style.setProperty('--selected-color', weapon.color);
    slotHeaderText.textContent = `SLOT 01 // PRIMARY WEAPON - ${weapon.name.toUpperCase()}`;
    slotModeBadge.textContent = weapon.automatic ? 'AUTO' : 'SEMI';

    for (const [id, btn] of cardButtons.entries()) {
      const isSelected = id === weapon.id;
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-checked', String(isSelected));
    }

    renderDetailStats(weapon);
    if (preview3D) {
      preview3D.setWeapon(weapon);
    }
  }

  // Build the 3 primary weapon cards
  for (const weapon of weapons) {
    const m = computeWeaponMetrics(weapon);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'term-weapon-card';
    card.setAttribute('role', 'radio');
    card.setAttribute('tabindex', '0');
    card.style.setProperty('--weapon-color', weapon.color);

    const cardStats = [
      { label: 'DMG', val: m.dmgCardVal, pct: m.dmgPct },
      { label: 'ROF', val: m.rofCardVal, pct: m.rofPct },
      { label: 'MAG', val: m.magCardVal, pct: m.magPct },
      { label: 'ACC', val: m.accVal, pct: m.accPct },
    ];

    const statsHtml = cardStats
      .map((s) => {
        const filled = Math.round((s.pct / 100) * CARD_SEGMENTS);
        return `
          <div class="card-stat-row">
            <span class="card-stat-label">${s.label}</span>
            <div class="card-seg-track">${buildSegmentsHtml(CARD_SEGMENTS, filled)}</div>
            <span class="card-stat-val">${s.val}</span>
          </div>
        `;
      })
      .join('');

    card.innerHTML = `
      <div class="card-top-row">
        <h2 class="card-weapon-name">${weapon.name.toUpperCase()}</h2>
        <span class="card-mode-tag">${weapon.automatic ? 'AUTO' : 'SEMI'}</span>
      </div>
      <div class="card-body-row">
        <div class="card-visual-col">
          <div class="card-thumb-box">
            <img class="card-thumb-img hidden" alt="${weapon.name}" />
            <span class="card-thumb-fallback">${weapon.name}</span>
          </div>
          <p class="card-desc">${weapon.description}</p>
        </div>
        <div class="card-stats-col">${statsHtml}</div>
      </div>
      <span class="card-equipped-badge">EQUIPPED</span>
    `;

    card.addEventListener('click', () => selectWeapon(weapon, true));
    card.addEventListener('mouseenter', () => {
      if (onUiHover) onUiHover();
    });

    cardButtons.set(weapon.id, card);
    leftCol.appendChild(card);
  }

  // Menu keyboard navigation (Up/Down/W/S, 1/2/3, Enter)
  function onMenuKeyDown(event) {
    if (container.classList.contains('hidden')) return;
    if (isSettingsOpen && isSettingsOpen()) return;

    const idx = weapons.findIndex((w) => w.id === selectedWeapon.id);
    if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      event.preventDefault();
      selectWeapon(weapons[(idx + 1) % weapons.length], true);
    } else if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      event.preventDefault();
      selectWeapon(weapons[(idx + weapons.length - 1) % weapons.length], true);
    } else if (event.code === 'Digit1' && weapons[0]) {
      selectWeapon(weapons[0], true);
    } else if (event.code === 'Digit2' && weapons[1]) {
      selectWeapon(weapons[1], true);
    } else if (event.code === 'Digit3' && weapons[2]) {
      selectWeapon(weapons[2], true);
    } else if (event.code === 'Enter' && modelsReady) {
      event.preventDefault();
      if (onUiClick) onUiClick();
      onStart(selectedWeapon);
    }
  }
  window.addEventListener('keydown', onMenuKeyDown);

  startBtn.addEventListener('click', () => {
    if (!modelsReady) return;
    if (onUiClick) onUiClick();
    onStart(selectedWeapon);
  });
  startBtn.addEventListener('mouseenter', () => {
    if (onUiHover) onUiHover();
  });

  levelSelectEl.addEventListener('change', () => {
    setSelectedLevelId(levelSelectEl.value);
    if (onUiClick) onUiClick();
  });

  editorBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    if (onOpenEditor) onOpenEditor();
  });
  editorBtn.addEventListener('mouseenter', () => {
    if (onUiHover) onUiHover();
  });

  settingsBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    if (onOpenSettings) onOpenSettings();
  });
  settingsBtn.addEventListener('mouseenter', () => {
    if (onUiHover) onUiHover();
  });

  // Initial state
  selectWeapon(selectedWeapon, false);
  refreshRecords();
  refreshLevels();
  ensurePreview3D();

  return {
    show() {
      refreshRecords();
      refreshLevels();
      container.classList.remove('hidden');
      ensurePreview3D();
      if (preview3D) preview3D.setActive(true);
    },
    hide() {
      container.classList.add('hidden');
      disposePreview3D();
    },
    getSelectedWeapon() {
      return selectedWeapon;
    },
    setLoadingProgress(progress, loaded, total) {
      const pct = Math.round(progress * 100);
      preloadBarEl.style.width = `${pct}%`;
      preloadTextEl.textContent = `Loading models (${loaded}/${total})...`;
      if (progress >= 1) {
        modelsReady = true;
        preloadStatusEl.classList.add('hidden');
        startBtn.disabled = false;
        startLabel.textContent = 'START GAME';
      }
    },
    setPreviewImages(previewMap) {
      previewImages = previewMap;
      for (const [id, btn] of cardButtons.entries()) {
        const url = previewImages.get(id);
        const img = btn.querySelector('.card-thumb-img');
        const fb = btn.querySelector('.card-thumb-fallback');
        if (url && img) {
          img.src = url;
          img.classList.remove('hidden');
          if (fb) fb.classList.add('hidden');
        }
      }
      if (pistolWeapon && previewImages.get(pistolWeapon.id)) {
        pistolImgEl.src = previewImages.get(pistolWeapon.id);
        pistolImgEl.classList.remove('hidden');
      }
      if (knifeWeapon && previewImages.get(knifeWeapon.id)) {
        knifeImgEl.src = previewImages.get(knifeWeapon.id);
        knifeImgEl.classList.remove('hidden');
      }
      if (preview3D) {
        preview3D.refreshModel();
      }
    },
  };
}
