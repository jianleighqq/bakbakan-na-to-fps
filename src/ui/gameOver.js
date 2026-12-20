/**
 * Game Over Screen UI (After-Action Report)
 *
 * Built once on startup and updated when shown. Features a 0.6s input guard,
 * 1.0s score count-up animation, data-driven wave threat levels, segmented
 * score/accuracy bars, loadout summary, and keyboard navigation.
 */

const TITLE_TEXT = 'BAKBAKAN NA TO FPS';
const INPUT_GUARD_MS = 600;
const COUNT_UP_DURATION = 1.0;
const SCORE_SEGMENTS = 20;
const ACC_SEGMENTS = 12;

const THREAT_THRESHOLDS = [
  { minWave: 12, label: 'EXTREME' },
  { minWave: 8, label: 'HIGH' },
  { minWave: 5, label: 'MEDIUM' },
  { minWave: 3, label: 'LOW-MEDIUM' },
  { minWave: 0, label: 'LOW' },
];

function getThreatLevel(wave) {
  for (const t of THREAT_THRESHOLDS) {
    if (wave >= t.minWave) return t.label;
  }
  return 'LOW';
}

function formatSurvivalTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatMinSecTag(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins} MIN ${secs} SEC`;
}

function buildSegments(count) {
  let html = '';
  for (let i = 0; i < count; i++) {
    html += '<span class="t-seg"></span>';
  }
  return html;
}

export function createGameOverUI({ container, getWeaponPreviewUrl, onPlayAgain, onMainMenu, onUiClick, onUiHover }) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  container.innerHTML = `
    <div class="t-frame danger" aria-hidden="true">
      <div class="t-grid"></div>
      <div class="t-scanlines"></div>
      <div class="t-border">
        <span class="t-corner tl"></span>
        <span class="t-corner tr"></span>
        <span class="t-corner bl"></span>
        <span class="t-corner br"></span>
      </div>
    </div>

    <div class="go-shell">
      <!-- Top Bar -->
      <header class="go-topbar">
        <div class="go-brand-left">
          <svg class="go-warn-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="M12 2L1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2v-5h2v5z"/>
          </svg>
          <span>${TITLE_TEXT} // <strong class="go-red">SIMULATION TERMINATED</strong></span>
        </div>
        <div class="go-status-right">
          <span>TERMINAL STATUS: DISCONNECTED</span>
          <span class="go-err-code">ERROR_CODE_0x02</span>
        </div>
      </header>

      <!-- Center Header -->
      <div class="go-header go-stagger" style="--stagger: 0">
        <span class="go-tag">SIMULATION TERMINATED</span>
        <div class="go-title-row">
          <svg class="go-chevron-dec" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path fill="currentColor" d="M8.5 5l7 7-7 7-1.8-1.8L11.9 12 6.7 6.8 8.5 5zm6 0l7 7-7 7-1.8-1.8L17.9 12l-5.2-5.2L14.5 5z"/>
          </svg>
          <h2 id="go-main-title" class="go-title">GAME OVER</h2>
          <svg class="go-chevron-dec flip" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path fill="currentColor" d="M8.5 5l7 7-7 7-1.8-1.8L11.9 12 6.7 6.8 8.5 5zm6 0l7 7-7 7-1.8-1.8L17.9 12l-5.2-5.2L14.5 5z"/>
          </svg>
        </div>
        <p class="go-subtitle">AFTER-ACTION REPORT // SESSION DEBRIEF // SYSTEM FAILURE</p>
      </div>

      <!-- Final Score Panel -->
      <section class="t-panel danger go-score-panel go-stagger" style="--stagger: 1">
        <div class="go-score-left">
          <span class="go-panel-label">FINAL SCORE</span>
          <div id="go-final-score" class="go-final-score">0</div>
        </div>

        <div class="go-score-right">
          <div class="go-highscore-badge">
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
              <path fill="currentColor" d="M5 12l7-7 7 7-2.2 2.2L12 9.4l-4.8 4.8L5 12zm0 5l7-7 7 7-2.2 2.2L12 14.4l-4.8 4.8L5 17z"/>
            </svg>
            <span id="go-hs-label">HIGH SCORE</span>
            <strong id="go-hs-value">0</strong>
          </div>

          <div class="go-bar-wrap">
            <div class="go-bar-meta">
              <span id="go-score-ratio">0 / 0</span>
              <span id="go-pct-marker" class="go-pct-marker">0%</span>
            </div>
            <div id="go-score-segbar" class="t-segbar" style="--seg-color: var(--accent-danger)">
              ${buildSegments(SCORE_SEGMENTS)}
            </div>
            <div id="go-record-gap" class="go-record-gap">RECORD GAP: 0</div>
          </div>
        </div>
      </section>

      <!-- 2x2 Stat Grid -->
      <section class="go-stats-grid">
        <div class="t-panel go-stat-card go-stagger" style="--stagger: 2">
          <div class="go-stat-top">
            <span class="go-stat-label">WAVE REACHED</span>
            <span id="go-threat-tag" class="go-stat-tag">THREAT LEVEL: LOW</span>
          </div>
          <div class="go-stat-body">
            <svg class="go-stat-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path fill="currentColor" d="M3 17h18v2H3v-2zm0-5h18v2H3v-2zm0-5h18v2H3V7z"/>
            </svg>
            <span id="go-wave-val" class="go-stat-val">Wave 0</span>
          </div>
        </div>

        <div class="t-panel go-stat-card go-stagger" style="--stagger: 3">
          <div class="go-stat-top">
            <span class="go-stat-label">KILLS / HEADSHOTS</span>
            <span id="go-hs-ratio-tag" class="go-stat-tag">0% HEADSHOT RATIO</span>
          </div>
          <div class="go-stat-body">
            <svg class="go-stat-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path fill="currentColor" d="M12 2a10 10 0 1010 10A10 10 0 0012 2zm0 18a8 8 0 118-8 8 8 0 01-8 8zm0-11a3 3 0 103 3 3 3 0 00-3-3z"/>
            </svg>
            <span id="go-kills-val" class="go-stat-val">0 (0 HS)</span>
          </div>
        </div>

        <div class="t-panel go-stat-card go-stagger" style="--stagger: 4">
          <div class="go-stat-top">
            <span class="go-stat-label">ACCURACY</span>
            <span class="go-stat-tag">HIT RATIO</span>
          </div>
          <div class="go-stat-body">
            <svg class="go-stat-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path fill="currentColor" d="M11 2v2.07A8 8 0 004.07 11H2v2h2.07A8 8 0 0011 19.93V22h2v-2.07A8 8 0 0019.93 13H22v-2h-2.07A8 8 0 0013 4.07V2h-2zm1 4a6 6 0 11-6 6 6 6 0 016-6z"/>
            </svg>
            <span id="go-acc-val" class="go-stat-val">0%</span>
          </div>
          <div id="go-acc-segbar" class="t-segbar" style="margin-top: 6px;">
            ${buildSegments(ACC_SEGMENTS)}
          </div>
        </div>

        <div class="t-panel go-stat-card go-stagger" style="--stagger: 5">
          <div class="go-stat-top">
            <span class="go-stat-label">SURVIVAL TIME</span>
            <span id="go-time-tag" class="go-stat-tag">0 MIN 0 SEC</span>
          </div>
          <div class="go-stat-body">
            <svg class="go-stat-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path fill="currentColor" d="M12 2a10 10 0 1010 10A10 10 0 0012 2zm1 11H8v-2h3V6h2v7z"/>
            </svg>
            <span id="go-time-val" class="go-stat-val">00:00</span>
          </div>
        </div>
      </section>

      <!-- Loadout Panel (Gold Accent) -->
      <section class="t-panel gold go-loadout-panel go-stagger" style="--stagger: 6">
        <span class="go-loadout-tag">WEAPON PERFORMANCE LOGGED // AMMUNITION EXHAUSTED</span>
        <div class="go-loadout-content">
          <div class="go-weapon-thumb-wrap">
            <img id="go-weapon-img" class="go-weapon-img hidden" alt="Primary Weapon" />
            <span id="go-weapon-fallback" class="go-weapon-fallback">—</span>
          </div>
          <div class="go-loadout-col">
            <span class="go-stat-label">PRIMARY WEAPON</span>
            <strong id="go-primary-val" class="go-loadout-val">—</strong>
          </div>
          <div class="go-loadout-divider" aria-hidden="true"></div>
          <div class="go-loadout-col">
            <div class="go-most-row">
              <svg class="go-gold-rank" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="currentColor" d="M5 12l7-7 7 7-2.2 2.2L12 9.4l-4.8 4.8L5 12zm0 5l7-7 7 7-2.2 2.2L12 14.4l-4.8 4.8L5 17z"/>
              </svg>
              <span class="go-stat-label">MOST KILLS WITH</span>
            </div>
            <strong id="go-most-kills-val" class="go-loadout-val">--</strong>
          </div>
        </div>
      </section>

      <!-- Actions -->
      <div class="go-actions go-stagger" style="--stagger: 7">
        <button type="button" id="gameover-play-again" class="t-button t-button-primary">
          <span>PLAY AGAIN &gt;&gt;</span>
          <span class="t-keycap">SPACE</span>
        </button>
        <button type="button" id="gameover-main-menu" class="t-button t-button-secondary">
          <span>MAIN MENU</span>
          <span class="t-keycap">ESC</span>
        </button>
      </div>

      <!-- Footer -->
      <footer class="go-footer">
        <span>${TITLE_TEXT} // AFTER-ACTION DATA</span>
        <span>SESSION END</span>
      </footer>
    </div>
  `;

  const mainTitleEl = container.querySelector('#go-main-title');
  const finalScoreEl = container.querySelector('#go-final-score');
  const hsLabelEl = container.querySelector('#go-hs-label');
  const hsValueEl = container.querySelector('#go-hs-value');
  const scoreRatioEl = container.querySelector('#go-score-ratio');
  const pctMarkerEl = container.querySelector('#go-pct-marker');
  const scoreSegs = container.querySelectorAll('#go-score-segbar .t-seg');
  const recordGapEl = container.querySelector('#go-record-gap');

  const threatTagEl = container.querySelector('#go-threat-tag');
  const waveValEl = container.querySelector('#go-wave-val');
  const hsRatioTagEl = container.querySelector('#go-hs-ratio-tag');
  const killsValEl = container.querySelector('#go-kills-val');
  const accValEl = container.querySelector('#go-acc-val');
  const accSegs = container.querySelectorAll('#go-acc-segbar .t-seg');
  const timeTagEl = container.querySelector('#go-time-tag');
  const timeValEl = container.querySelector('#go-time-val');

  const weaponImgEl = container.querySelector('#go-weapon-img');
  const weaponFallbackEl = container.querySelector('#go-weapon-fallback');
  const primaryValEl = container.querySelector('#go-primary-val');
  const mostKillsValEl = container.querySelector('#go-most-kills-val');

  const playAgainBtn = container.querySelector('#gameover-play-again');
  const mainMenuBtn = container.querySelector('#gameover-main-menu');

  let visible = false;
  let openedAtMs = 0;
  let countRafId = null;
  let targetScore = 0;

  function stopCountUp() {
    if (countRafId !== null) {
      cancelAnimationFrame(countRafId);
      countRafId = null;
    }
  }

  function finishCountUp() {
    stopCountUp();
    finalScoreEl.textContent = targetScore.toLocaleString();
  }

  function onKeyDown(event) {
    if (!visible) return;
    if (performance.now() - openedAtMs < INPUT_GUARD_MS) return;

    // Any key after guard skips count-up animation
    if (countRafId !== null) {
      finishCountUp();
    }

    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      if (onUiClick) onUiClick();
      if (onPlayAgain) onPlayAgain();
    } else if (event.code === 'Escape') {
      event.preventDefault();
      if (onUiClick) onUiClick();
      if (onMainMenu) onMainMenu();
    }
  }

  window.addEventListener('keydown', onKeyDown);

  playAgainBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    if (onPlayAgain) onPlayAgain();
  });
  mainMenuBtn.addEventListener('click', () => {
    if (onUiClick) onUiClick();
    if (onMainMenu) onMainMenu();
  });
  for (const btn of [playAgainBtn, mainMenuBtn]) {
    btn.addEventListener('mouseenter', () => {
      if (onUiHover) onUiHover();
    });
  }

  return {
    show(stats, weapon) {
      visible = true;
      openedAtMs = performance.now();
      targetScore = stats.score || 0;

      // High score & bar ratio (0-safe)
      const high = stats.highScore || 0;
      const pct = high > 0 ? Math.min(100, Math.round((targetScore / high) * 100)) : targetScore > 0 ? 100 : 0;
      const filledScoreSegs = Math.round((pct / 100) * SCORE_SEGMENTS);

      hsValueEl.textContent = high.toLocaleString();
      scoreRatioEl.textContent = `${targetScore.toLocaleString()} / ${high.toLocaleString()}`;
      pctMarkerEl.textContent = `${pct}%`;

      scoreSegs.forEach((seg, i) => seg.classList.toggle('filled', i < filledScoreSegs));

      if (stats.isNewHighScore) {
        hsLabelEl.textContent = 'NEW HIGH SCORE';
        hsLabelEl.classList.add('new-record');
        const diff = targetScore - (stats.previousHighScore || 0);
        recordGapEl.textContent = `NEW RECORD +${Math.max(0, diff).toLocaleString()}`;
        recordGapEl.classList.add('new-record');
      } else {
        hsLabelEl.textContent = 'HIGH SCORE';
        hsLabelEl.classList.remove('new-record');
        const gap = Math.max(0, high - targetScore);
        recordGapEl.textContent = gap > 0 ? `RECORD GAP: -${gap.toLocaleString()}` : 'TIED RECORD';
        recordGapEl.classList.remove('new-record');
      }

      // 2x2 Stat Grid
      threatTagEl.textContent = `THREAT LEVEL: ${getThreatLevel(stats.highestWave)}`;
      waveValEl.textContent = `Wave ${stats.highestWave}`;

      hsRatioTagEl.textContent = `${stats.headshotRatio || 0}% HEADSHOT RATIO`;
      killsValEl.textContent = `${stats.kills} (${stats.headshots} HS)`;

      const acc = stats.accuracy || 0;
      accValEl.textContent = `${acc}%`;
      const filledAccSegs = Math.round((acc / 100) * ACC_SEGMENTS);
      accSegs.forEach((seg, i) => seg.classList.toggle('filled', i < filledAccSegs));

      timeTagEl.textContent = formatMinSecTag(stats.survivalTime);
      timeValEl.textContent = formatSurvivalTime(stats.survivalTime);

      // Loadout Panel
      const previewUrl = getWeaponPreviewUrl ? getWeaponPreviewUrl(weapon.id) : null;
      if (previewUrl) {
        weaponImgEl.src = previewUrl;
        weaponImgEl.classList.remove('hidden');
        weaponFallbackEl.classList.add('hidden');
      } else {
        weaponImgEl.classList.add('hidden');
        weaponFallbackEl.textContent = weapon.name;
        weaponFallbackEl.classList.remove('hidden');
      }

      primaryValEl.textContent = `${weapon.name} (Knife: ${stats.knifeKills || 0})`;
      primaryValEl.style.color = weapon.color;
      mostKillsValEl.textContent = stats.mostKillsWeapon || '--';

      // Trigger one-shot entry animation & count-up
      container.classList.remove('hidden');
      if (!prefersReducedMotion) {
        mainTitleEl.classList.remove('go-flicker');
        void mainTitleEl.offsetWidth;
        mainTitleEl.classList.add('go-flicker');

        const start = performance.now();
        const step = (now) => {
          if (!visible) return;
          const t = Math.min(1, (now - start) / (COUNT_UP_DURATION * 1000));
          const eased = 1 - Math.pow(1 - t, 3);
          finalScoreEl.textContent = Math.round(targetScore * eased).toLocaleString();
          if (t < 1) {
            countRafId = requestAnimationFrame(step);
          } else {
            countRafId = null;
          }
        };
        countRafId = requestAnimationFrame(step);
      } else {
        finalScoreEl.textContent = targetScore.toLocaleString();
      }

      playAgainBtn.focus();
    },

    hide() {
      visible = false;
      stopCountUp();
      container.classList.add('hidden');
    },

    dispose() {
      visible = false;
      stopCountUp();
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}
