/**
 * Game Over Screen UI
 *
 * Displays final score, high score (with "NEW HIGH SCORE" badge when beaten),
 * wave reached, kills, headshots, accuracy, survival time, and weapon used,
 * with PLAY AGAIN and MAIN MENU actions.
 */
function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createGameOverUI({ container, onPlayAgain, onMainMenu }) {
  return {
    show(stats, weapon) {
      const recordBadge = stats.isNewHighScore
        ? `<div class="new-record-badge">NEW HIGH SCORE!</div>`
        : '';

      container.innerHTML = `
        <div class="gameover-card">
          <span class="death-eyebrow">Simulation Terminated</span>
          <h2 class="death-title">GAME OVER</h2>
          ${recordBadge}
          <div class="gameover-grid">
            <div class="gameover-stat">
              <span class="gameover-stat-label">Final Score</span>
              <span class="gameover-stat-val">${stats.score.toLocaleString()}</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">High Score</span>
              <span class="gameover-stat-val">${stats.highScore.toLocaleString()}</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">Wave Reached</span>
              <span class="gameover-stat-val">Wave ${stats.highestWave}</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">Kills / Headshots</span>
              <span class="gameover-stat-val">${stats.kills} (${stats.headshots} HS)</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">Accuracy</span>
              <span class="gameover-stat-val">${stats.accuracy}%</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">Survival Time</span>
              <span class="gameover-stat-val">${formatTime(stats.survivalTime)}</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">Primary Weapon</span>
              <span class="gameover-stat-val" style="color: ${weapon.color}">${weapon.name} (Knife: ${stats.knifeKills})</span>
            </div>
            <div class="gameover-stat">
              <span class="gameover-stat-label">Most Kills With</span>
              <span class="gameover-stat-val">${stats.mostKillsWeapon}</span>
            </div>
          </div>

          <div class="gameover-actions">
            <button type="button" id="gameover-play-again" class="start-button">
              PLAY AGAIN
            </button>
            <button type="button" id="gameover-main-menu" class="pause-menu-btn">
              MAIN MENU
            </button>
          </div>
        </div>
      `;

      container.querySelector('#gameover-play-again').addEventListener('click', () => {
        if (onPlayAgain) onPlayAgain();
      });
      container.querySelector('#gameover-main-menu').addEventListener('click', () => {
        if (onMainMenu) onMainMenu();
      });

      container.classList.remove('hidden');
    },

    hide() {
      container.classList.add('hidden');
    },
  };
}
