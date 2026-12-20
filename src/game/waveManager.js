/**
 * Endless Wave System
 *
 * Manages pre-wave countdowns, data-driven wave scaling, batched spawning
 * with an active-enemy cap, and 5th-wave Boss encounters.
 */

const COUNTDOWN_DURATION = 3.0; // seconds before each wave starts
const WAVE_CLEAR_DELAY = 2.0; // breathing room after clearing a wave
const MAX_ALIVE_CAP = 20;
const BATCH_SIZE = 4;
const BATCH_INTERVAL = 2.2;

const BASE_ENEMY_COUNT = 5;
const ENEMIES_PER_WAVE = 3;
const HEALTH_SCALE_PER_WAVE = 0.08;
const MAX_HEALTH_MULT = 2.2;
const SPEED_SCALE_PER_WAVE = 0.03;
const MAX_SPEED_MULT = 1.35;

export function createWaveManager({ enemyManager }) {
  let currentWave = 0;
  let phase = 'IDLE'; // IDLE | COUNTDOWN | ACTIVE | CLEARED_WAIT
  let timer = 0;
  let batchTimer = 0;
  let spawnQueue = [];
  let enemiesRemaining = 0;

  const listeners = {
    waveCountdown: new Set(),
    waveStart: new Set(),
    waveCleared: new Set(),
  };

  function emit(event, payload) {
    const set = listeners[event];
    if (!set) return;
    for (const fn of set) fn(payload);
  }

  function pickEnemyTypeForWave(wave) {
    const r = Math.random();
    if (wave === 1) return 'grunt';
    if (wave === 2) return r < 0.65 ? 'grunt' : 'runner';
    if (r < 0.45) return 'grunt';
    if (r < 0.75) return 'runner';
    return 'shooter';
  }

  function buildWaveQueue(wave) {
    const total = BASE_ENEMY_COUNT + (wave - 1) * ENEMIES_PER_WAVE;
    const isBossWave = wave % 5 === 0;
    const queue = [];

    if (isBossWave) {
      queue.push('boss-grunt');
      const escortCount = Math.max(3, Math.floor(total * 0.5));
      for (let i = 0; i < escortCount; i++) {
        queue.push(pickEnemyTypeForWave(wave));
      }
    } else {
      for (let i = 0; i < total; i++) {
        queue.push(pickEnemyTypeForWave(wave));
      }
    }

    return { queue, isBossWave };
  }

  const unsubKilled = enemyManager.on('enemyKilled', () => {
    if (phase !== 'ACTIVE') return;
    enemiesRemaining = Math.max(0, enemiesRemaining - 1);

    if (enemiesRemaining === 0 && spawnQueue.length === 0) {
      phase = 'CLEARED_WAIT';
      timer = WAVE_CLEAR_DELAY;
      emit('waveCleared', { wave: currentWave });
    }
  });

  function beginNextCountdown() {
    currentWave += 1;
    phase = 'COUNTDOWN';
    timer = COUNTDOWN_DURATION;
    emit('waveCountdown', {
      wave: currentWave,
      secondsLeft: Math.ceil(timer),
      isBossWave: currentWave % 5 === 0,
    });
  }

  function startActiveWave() {
    const { queue, isBossWave } = buildWaveQueue(currentWave);
    spawnQueue = queue;
    enemiesRemaining = queue.length;
    phase = 'ACTIVE';
    batchTimer = 0; // Spawn first batch immediately
    emit('waveStart', {
      wave: currentWave,
      totalEnemies: enemiesRemaining,
      isBossWave,
    });
  }

  function spawnBatch() {
    const healthMult = Math.min(
      MAX_HEALTH_MULT,
      1 + (currentWave - 1) * HEALTH_SCALE_PER_WAVE
    );
    const speedMult = Math.min(
      MAX_SPEED_MULT,
      1 + (currentWave - 1) * SPEED_SCALE_PER_WAVE
    );

    const alive = enemyManager.getActiveCount();
    const room = Math.max(0, MAX_ALIVE_CAP - alive);
    const toSpawn = Math.min(BATCH_SIZE, room, spawnQueue.length);

    for (let i = 0; i < toSpawn; i++) {
      const typeId = spawnQueue.shift();
      enemyManager.spawn(typeId, null, { healthMult, speedMult });
    }
  }

  return {
    start() {
      currentWave = 0;
      spawnQueue = [];
      enemiesRemaining = 0;
      beginNextCountdown();
    },

    update(dt) {
      if (phase === 'COUNTDOWN') {
        const prevCeil = Math.ceil(timer);
        timer -= dt;
        const nextCeil = Math.max(1, Math.ceil(timer));
        if (timer <= 0) {
          startActiveWave();
        } else if (nextCeil !== prevCeil) {
          emit('waveCountdown', {
            wave: currentWave,
            secondsLeft: nextCeil,
            isBossWave: currentWave % 5 === 0,
          });
        }
      } else if (phase === 'ACTIVE') {
        if (spawnQueue.length > 0) {
          batchTimer -= dt;
          if (batchTimer <= 0) {
            spawnBatch();
            batchTimer = BATCH_INTERVAL;
          }
        }
      } else if (phase === 'CLEARED_WAIT') {
        timer -= dt;
        if (timer <= 0) {
          beginNextCountdown();
        }
      }
    },

    getCurrentWave: () => currentWave,
    getEnemiesRemaining: () => enemiesRemaining,
    isBossWave: () => currentWave > 0 && currentWave % 5 === 0,
    isInCountdown: () => phase === 'COUNTDOWN',

    onWaveCountdown(fn) {
      listeners.waveCountdown.add(fn);
      return () => listeners.waveCountdown.delete(fn);
    },
    onWaveStart(fn) {
      listeners.waveStart.add(fn);
      return () => listeners.waveStart.delete(fn);
    },
    onWaveCleared(fn) {
      listeners.waveCleared.add(fn);
      return () => listeners.waveCleared.delete(fn);
    },

    dispose() {
      unsubKilled();
      listeners.waveCountdown.clear();
      listeners.waveStart.clear();
      listeners.waveCleared.clear();
    },
  };
}
