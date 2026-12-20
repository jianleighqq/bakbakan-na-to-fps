/**
 * Procedural Sound Synthesizer & Generative Dark Sci-Fi Music
 *
 * All SFX and ambient music are synthesized with WebAudio oscillators,
 * filtered noise buffers, and smooth gain envelopes (no external audio files).
 */
export function createSoundSystem(audio) {
  let musicRunning = false;
  let musicIntensity = 0; // 0 = calm, 1 = active wave, 2 = boss wave
  let musicTimerId = null;
  let nextNoteTime = 0;
  let stepIndex = 0;
  let droneOsc1 = null;
  let droneOsc2 = null;
  let droneGain = null;

  let heartbeatTimer = 0;

  function pitchJitter(amount = 0.06) {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  function playTone({
    type = 'sine',
    freqStart = 440,
    freqEnd = 220,
    duration = 0.15,
    gain = 0.25,
    delay = 0,
    dest = null,
  }) {
    if (!audio.canSpawnVoice()) return;
    const ctx = audio.getContext();
    const target = dest || audio.getSfxBus();
    if (!ctx || !target) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(target);

    audio.trackVoice(osc, duration + delay);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  function playNoise({
    filterType = 'bandpass',
    freqStart = 1200,
    freqEnd = 400,
    q = 1.0,
    duration = 0.15,
    gain = 0.3,
    delay = 0,
    priority = 1,
    dest = null,
  }) {
    if (!audio.canSpawnVoice(priority)) return;
    const ctx = audio.getContext();
    const buf = audio.getNoiseBuffer();
    const target = dest || audio.getSfxBus();
    if (!ctx || !buf || !target) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(target);

    audio.trackVoice(src, duration + delay);
    src.start(now, Math.random() * 0.5, duration + 0.02);
  }

  // =========================================================================
  // Weapon Sounds
  // =========================================================================
  function playWeaponShot(weaponId) {
    const j = pitchJitter(0.06);
    if (weaponId === 'pistol') {
      playTone({ type: 'triangle', freqStart: 320 * j, freqEnd: 85, duration: 0.09, gain: 0.32 });
      playNoise({ filterType: 'highpass', freqStart: 1800 * j, freqEnd: 650, duration: 0.08, gain: 0.28 });
    } else if (weaponId === 'assault-rifle') {
      playTone({ type: 'sawtooth', freqStart: 220 * j, freqEnd: 65, duration: 0.075, gain: 0.22 });
      playNoise({ filterType: 'bandpass', freqStart: 1600 * j, freqEnd: 500, q: 1.2, duration: 0.085, gain: 0.28 });
    } else if (weaponId === 'shotgun') {
      playTone({ type: 'sine', freqStart: 145 * j, freqEnd: 38, duration: 0.26, gain: 0.45 });
      playNoise({ filterType: 'lowpass', freqStart: 2600 * j, freqEnd: 240, duration: 0.32, gain: 0.45 });
    } else {
      // Sniper rifle: loud crack + long tail
      playTone({ type: 'sawtooth', freqStart: 420 * j, freqEnd: 52, duration: 0.18, gain: 0.38 });
      playNoise({ filterType: 'bandpass', freqStart: 3200 * j, freqEnd: 280, q: 0.8, duration: 0.55, gain: 0.44 });
    }
  }

  function playDryFire() {
    playTone({ type: 'square', freqStart: 950, freqEnd: 420, duration: 0.03, gain: 0.14 });
  }

  function playReload(reloadTime) {
    // Mag out, mag in, bolt/pump click timed to reloadTime
    playTone({ type: 'triangle', freqStart: 380, freqEnd: 180, duration: 0.07, gain: 0.16, delay: 0.05 });
    playTone({ type: 'triangle', freqStart: 220, freqEnd: 480, duration: 0.08, gain: 0.18, delay: reloadTime * 0.48 });
    playNoise({ filterType: 'highpass', freqStart: 2400, freqEnd: 1200, duration: 0.06, gain: 0.16, delay: reloadTime * 0.82 });
  }

  function playDraw() {
    playNoise({ filterType: 'bandpass', freqStart: 700, freqEnd: 1400, duration: 0.12, gain: 0.12 });
  }

  function playWeaponSwitch(weapon) {
    const j = pitchJitter(0.05);
    if (weapon.type === 'melee') {
      // Crisp metallic blade "shing"
      playTone({ type: 'sine', freqStart: 1900 * j, freqEnd: 2900 * j, duration: 0.14, gain: 0.15 });
      playNoise({ filterType: 'highpass', freqStart: 3200, freqEnd: 1800, duration: 0.1, gain: 0.12 });
    } else {
      // Metallic gun slide & click
      playTone({ type: 'triangle', freqStart: 320 * j, freqEnd: 560 * j, duration: 0.06, gain: 0.14 });
      playNoise({ filterType: 'bandpass', freqStart: 1400 * j, freqEnd: 2200, duration: 0.08, gain: 0.14, delay: 0.04 });
    }
  }

  function playKnifeSwing(isHeavy) {
    const j = pitchJitter(0.08);
    playNoise({
      filterType: 'bandpass',
      freqStart: (isHeavy ? 650 : 1100) * j,
      freqEnd: (isHeavy ? 220 : 380) * j,
      q: 1.5,
      duration: isHeavy ? 0.22 : 0.14,
      gain: isHeavy ? 0.26 : 0.18,
    });
  }

  function playKnifeHitFlesh(pos, isHeadshot) {
    withPanner(pos, (dest) => {
      playTone({ type: 'triangle', freqStart: 150 * pitchJitter(), freqEnd: 55, duration: 0.09, gain: 0.28, dest });
      playNoise({ filterType: 'bandpass', freqStart: 2400, freqEnd: 900, duration: 0.08, gain: 0.22, dest });
      if (isHeadshot) {
        playTone({ type: 'sine', freqStart: 1550, freqEnd: 2100, duration: 0.12, gain: 0.24, dest });
      }
    });
  }

  function playKnifeHitWall(pos) {
    withPanner(pos, (dest) => {
      playTone({ type: 'sine', freqStart: 2200 * pitchJitter(), freqEnd: 1600, duration: 0.09, gain: 0.2, dest });
      playNoise({ filterType: 'highpass', freqStart: 3000, freqEnd: 1800, duration: 0.06, gain: 0.16, dest });
    });
  }

  // =========================================================================
  // Spatial Enemy Sounds
  // =========================================================================
  function withPanner(pos, fn) {
    const panner = pos ? audio.createSpatialPanner(pos) : null;
    fn(panner);
  }

  function playEnemySpawn(pos) {
    withPanner(pos, (dest) => {
      playTone({ type: 'sine', freqStart: 120, freqEnd: 340, duration: 0.25, gain: 0.18, dest });
    });
  }

  function playEnemyHit(pos, isHeadshot) {
    withPanner(pos, (dest) => {
      playTone({ type: 'triangle', freqStart: 160 * pitchJitter(), freqEnd: 70, duration: 0.07, gain: 0.24, dest });
      if (isHeadshot) {
        playTone({ type: 'sine', freqStart: 1450, freqEnd: 1950, duration: 0.12, gain: 0.25, dest });
      }
    });
  }

  function playEnemyDeath(pos) {
    withPanner(pos, (dest) => {
      playTone({ type: 'sawtooth', freqStart: 240, freqEnd: 48, duration: 0.28, gain: 0.26, dest });
      playNoise({ filterType: 'lowpass', freqStart: 1400, freqEnd: 180, duration: 0.25, gain: 0.22, dest });
    });
  }

  function playEnemyAttack(pos, typeId) {
    withPanner(pos, (dest) => {
      if (typeId === 'runner') {
        playTone({ type: 'sawtooth', freqStart: 580, freqEnd: 880, duration: 0.14, gain: 0.18, dest });
      } else if (typeId === 'shooter') {
        playTone({ type: 'sine', freqStart: 760, freqEnd: 240, duration: 0.14, gain: 0.2, dest });
      } else {
        playNoise({ filterType: 'bandpass', freqStart: 600, freqEnd: 220, duration: 0.12, gain: 0.2, dest });
      }
    });
  }

  function playProjectileImpact(pos) {
    withPanner(pos, (dest) => {
      playTone({ type: 'sine', freqStart: 320, freqEnd: 90, duration: 0.08, gain: 0.15, dest });
    });
  }

  // =========================================================================
  // Player, UI & Wave Sounds
  // =========================================================================
  function playFootstep(isSprinting, isCrouched = false) {
    const j = pitchJitter(0.1);
    const freq = (isSprinting ? 480 : isCrouched ? 220 : 340) * j;
    const gain = isSprinting ? 0.14 : isCrouched ? 0.036 : 0.09;
    playNoise({
      filterType: 'lowpass',
      freqStart: freq,
      freqEnd: 75,
      duration: 0.055,
      gain,
      priority: 0,
    });
  }

  function playCrouchRustle(isCrouching) {
    playNoise({
      filterType: 'bandpass',
      freqStart: isCrouching ? 520 : 420,
      freqEnd: isCrouching ? 260 : 620,
      q: 1.4,
      duration: 0.09,
      gain: 0.045,
      priority: 0,
    });
  }

  function playJump() {
    playTone({ type: 'sine', freqStart: 140, freqEnd: 260, duration: 0.1, gain: 0.14 });
  }

  function playLand() {
    playNoise({ filterType: 'lowpass', freqStart: 360, freqEnd: 75, duration: 0.09, gain: 0.2 });
  }

  function playPlayerDamage() {
    playTone({ type: 'sawtooth', freqStart: 150, freqEnd: 60, duration: 0.18, gain: 0.34 });
    playNoise({ filterType: 'lowpass', freqStart: 900, freqEnd: 180, duration: 0.14, gain: 0.22 });
  }

  function updateHeartbeat(dt, hpPercent) {
    if (hpPercent >= 0.3 || hpPercent <= 0) {
      heartbeatTimer = 0;
      return;
    }
    heartbeatTimer -= dt;
    if (heartbeatTimer <= 0) {
      const intensity = 1 - hpPercent / 0.3;
      const g = 0.12 + intensity * 0.18;
      playTone({ type: 'sine', freqStart: 62, freqEnd: 42, duration: 0.12, gain: g });
      playTone({ type: 'sine', freqStart: 58, freqEnd: 38, duration: 0.11, gain: g * 0.75, delay: 0.16 });
      heartbeatTimer = 0.75 - intensity * 0.22;
    }
  }

  function playPickup(type) {
    if (type === 'health') {
      playTone({ type: 'sine', freqStart: 523, freqEnd: 659, duration: 0.14, gain: 0.2 });
      playTone({ type: 'sine', freqStart: 659, freqEnd: 784, duration: 0.18, gain: 0.2, delay: 0.08 });
    } else {
      playTone({ type: 'triangle', freqStart: 440, freqEnd: 660, duration: 0.12, gain: 0.18 });
      playTone({ type: 'triangle', freqStart: 660, freqEnd: 880, duration: 0.14, gain: 0.18, delay: 0.07 });
    }
  }

  function playWaveStart() {
    playTone({ type: 'sawtooth', freqStart: 110, freqEnd: 220, duration: 0.45, gain: 0.22 });
  }

  function playWaveCleared() {
    playTone({ type: 'triangle', freqStart: 440, freqEnd: 440, duration: 0.14, gain: 0.2 });
    playTone({ type: 'triangle', freqStart: 554, freqEnd: 554, duration: 0.14, gain: 0.2, delay: 0.1 });
    playTone({ type: 'triangle', freqStart: 659, freqEnd: 659, duration: 0.28, gain: 0.24, delay: 0.2 });
  }

  function playBossWarning() {
    playTone({ type: 'sawtooth', freqStart: 95, freqEnd: 70, duration: 0.4, gain: 0.28 });
    playTone({ type: 'sawtooth', freqStart: 95, freqEnd: 65, duration: 0.45, gain: 0.28, delay: 0.45 });
  }

  function playGameOver() {
    playTone({ type: 'sawtooth', freqStart: 220, freqEnd: 55, duration: 0.75, gain: 0.3 });
  }

  function playUiHover() {
    playTone({ type: 'sine', freqStart: 680, freqEnd: 760, duration: 0.035, gain: 0.06 });
  }

  function playUiClick() {
    playTone({ type: 'triangle', freqStart: 520, freqEnd: 320, duration: 0.055, gain: 0.12 });
  }

  // =========================================================================
  // Generative Dark Sci-Fi Ambient Music (AudioContext clock lookahead)
  // =========================================================================
  const SCALE_HZ = [55, 65.41, 73.42, 82.41, 98, 110, 130.81, 164.81]; // A minor dark sci-fi
  const ARP_PATTERN = [0, 2, 4, 3, 5, 4, 2, 1];

  function scheduleMusicNote(time, step) {
    const ctx = audio.getContext();
    const bus = audio.getMusicBus();
    if (!ctx || !bus) return;

    // Pulsing bass on every 2nd step
    if (step % 2 === 0) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(SCALE_HZ[0], time);
      const bassGain = 0.16 + musicIntensity * 0.06;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(bassGain, time + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
      osc.connect(env);
      env.connect(bus);
      osc.start(time);
      osc.stop(time + 0.35);
    }

    // Sparse arpeggio when wave is active or boss is present
    if (musicIntensity > 0 && (step % 2 === 1 || musicIntensity >= 2)) {
      const noteIdx = ARP_PATTERN[step % ARP_PATTERN.length];
      const freq = SCALE_HZ[noteIdx] * (musicIntensity >= 2 ? 2 : 1.5);
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.07, time + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
      osc.connect(env);
      env.connect(bus);
      osc.start(time);
      osc.stop(time + 0.28);
    }
  }

  function startMusic() {
    if (musicRunning) return;
    const ctx = audio.getContext();
    const bus = audio.getMusicBus();
    if (!ctx || !bus) return;

    musicRunning = true;
    stepIndex = 0;
    nextNoteTime = ctx.currentTime + 0.05;

    // Low drone pad
    droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    droneGain.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 0.8);
    droneGain.connect(bus);

    droneOsc1 = ctx.createOscillator();
    droneOsc1.type = 'sawtooth';
    droneOsc1.frequency.value = 55;
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 180;

    droneOsc2 = ctx.createOscillator();
    droneOsc2.type = 'sine';
    droneOsc2.frequency.value = 82.41;

    droneOsc1.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneOsc2.connect(droneGain);
    droneOsc1.start();
    droneOsc2.start();

    musicTimerId = setInterval(() => {
      if (!musicRunning || !ctx || ctx.state !== 'running') return;
      const stepDuration = musicIntensity >= 2 ? 0.22 : 0.28;
      while (nextNoteTime < ctx.currentTime + 0.15) {
        scheduleMusicNote(nextNoteTime, stepIndex);
        nextNoteTime += stepDuration;
        stepIndex += 1;
      }
    }, 60);
  }

  function stopMusic() {
    if (!musicRunning) return;
    musicRunning = false;
    if (musicTimerId !== null) {
      clearInterval(musicTimerId);
      musicTimerId = null;
    }

    const ctx = audio.getContext();
    if (ctx && droneGain) {
      const now = ctx.currentTime;
      droneGain.gain.setValueAtTime(droneGain.gain.value, now);
      droneGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      const o1 = droneOsc1;
      const o2 = droneOsc2;
      const g = droneGain;
      setTimeout(() => {
        try {
          o1?.stop();
          o2?.stop();
          o1?.disconnect();
          o2?.disconnect();
          g?.disconnect();
        } catch {
          // Ignore already-stopped oscillators
        }
      }, 280);
    }
    droneOsc1 = null;
    droneOsc2 = null;
    droneGain = null;
  }

  return {
    playWeaponShot,
    playDryFire,
    playReload,
    playDraw,
    playWeaponSwitch,
    playKnifeSwing,
    playKnifeHitFlesh,
    playKnifeHitWall,
    playEnemySpawn,
    playEnemyHit,
    playEnemyDeath,
    playEnemyAttack,
    playProjectileImpact,
    playFootstep,
    playCrouchRustle,
    playJump,
    playLand,
    playPlayerDamage,
    updateHeartbeat,
    playPickup,
    playWaveStart,
    playWaveCleared,
    playBossWarning,
    playGameOver,
    playUiHover,
    playUiClick,
    startMusic,
    stopMusic,
    setMusicIntensity(level) {
      musicIntensity = level;
    },
  };
}
