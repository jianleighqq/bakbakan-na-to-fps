/**
 * Score, Combo, Stats & High-Score Persistence
 *
 * Tracks total score, combo multiplier (up to x5, 4s window), kills,
 * headshots, accuracy, damage taken, highest wave, and survival time.
 */

const STORAGE_KEY_HIGH_SCORE = 'bakbakan_fps_high_score';
const STORAGE_KEY_BEST_WAVE = 'bakbakan_fps_best_wave';

const COMBO_WINDOW = 4.0; // seconds without a kill before combo resets
const MAX_COMBO = 5;
const HEADSHOT_BONUS = 50;
const KNIFE_KILL_BONUS = 25;
const WAVE_CLEAR_BASE_BONUS = 200;

export function loadBestRecords() {
  let highScore = 0;
  let bestWave = 0;
  try {
    highScore = Number(localStorage.getItem(STORAGE_KEY_HIGH_SCORE)) || 0;
    bestWave = Number(localStorage.getItem(STORAGE_KEY_BEST_WAVE)) || 0;
  } catch {
    // Ignore storage access errors (e.g. private browsing)
  }
  return { highScore, bestWave };
}

function saveBestRecords(highScore, bestWave) {
  try {
    localStorage.setItem(STORAGE_KEY_HIGH_SCORE, String(highScore));
    localStorage.setItem(STORAGE_KEY_BEST_WAVE, String(bestWave));
  } catch {
    // Ignore storage write errors
  }
}

export function createScoreSystem() {
  let score = 0;
  let highScore = 0;
  let previousHighScore = 0;
  let bestWave = 0;
  let isNewHighScore = false;

  let combo = 1;
  let comboTimer = 0;

  let kills = 0;
  let headshots = 0;
  let shotsFired = 0;
  let shotsHit = 0;
  let damageTaken = 0;
  let highestWave = 0;
  let survivalTime = 0;
  let killsByWeapon = {};
  let knifeKills = 0;

  function reset() {
    const saved = loadBestRecords();
    highScore = saved.highScore;
    previousHighScore = saved.highScore;
    bestWave = saved.bestWave;
    isNewHighScore = false;

    score = 0;
    combo = 1;
    comboTimer = 0;
    kills = 0;
    headshots = 0;
    shotsFired = 0;
    shotsHit = 0;
    damageTaken = 0;
    highestWave = 0;
    survivalTime = 0;
    killsByWeapon = {};
    knifeKills = 0;
  }

  reset();

  return {
    reset,

    update(dt) {
      survivalTime += dt;
      if (combo > 1) {
        comboTimer -= dt;
        if (comboTimer <= 0) {
          combo = 1;
          comboTimer = 0;
        }
      }
    },

    recordShotFired() {
      shotsFired += 1;
    },

    recordShotHit() {
      shotsHit += 1;
    },

    recordDamageTaken(amount) {
      damageTaken += Math.round(amount);
    },

    recordWaveReached(wave) {
      if (wave > highestWave) {
        highestWave = wave;
      }
    },

    recordKill({ baseScore, isHeadshot, weaponName = 'Unknown', isMelee = false }) {
      kills += 1;
      if (isHeadshot) headshots += 1;
      if (isMelee) knifeKills += 1;
      killsByWeapon[weaponName] = (killsByWeapon[weaponName] || 0) + 1;

      if (comboTimer > 0) {
        combo = Math.min(MAX_COMBO, combo + 1);
      } else {
        combo = 1;
      }
      comboTimer = COMBO_WINDOW;

      const rawPoints =
        baseScore +
        (isHeadshot ? HEADSHOT_BONUS : 0) +
        (isMelee ? KNIFE_KILL_BONUS : 0);
      const pointsEarned = rawPoints * combo;
      score += pointsEarned;

      if (score > highScore) {
        highScore = score;
        isNewHighScore = true;
      }

      return { pointsEarned, combo, isHeadshot };
    },

    recordWaveCleared(wave) {
      const bonus = WAVE_CLEAR_BASE_BONUS * wave;
      score += bonus;
      if (score > highScore) {
        highScore = score;
        isNewHighScore = true;
      }
      return bonus;
    },

    commitBestRecords() {
      const saved = loadBestRecords();
      const finalHigh = Math.max(saved.highScore, score);
      const finalBestWave = Math.max(saved.bestWave, highestWave);
      highScore = finalHigh;
      bestWave = finalBestWave;
      saveBestRecords(finalHigh, finalBestWave);
    },

    getScore: () => score,
    getCombo: () => combo,
    getKills: () => kills,

    getStats() {
      const accuracy = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : 0;
      const headshotRatio = kills > 0 ? Math.round((headshots / kills) * 100) : 0;
      let mostKillsWeapon = '--';
      let topCount = 0;
      for (const [wName, cnt] of Object.entries(killsByWeapon)) {
        if (cnt > topCount) {
          topCount = cnt;
          mostKillsWeapon = wName;
        }
      }
      return {
        score,
        highScore,
        previousHighScore,
        bestWave: Math.max(bestWave, highestWave),
        isNewHighScore,
        kills,
        headshots,
        headshotRatio,
        knifeKills,
        mostKillsWeapon,
        shotsFired,
        shotsHit,
        accuracy,
        damageTaken,
        highestWave,
        survivalTime,
      };
    },
  };
}
