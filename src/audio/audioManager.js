import * as THREE from 'three';
import { settingsStore } from '../settings/settingsStore.js';

const MAX_VOICES = 24;

/**
 * WebAudio Engine
 *
 * Manages a single AudioContext, master/SFX/music gain buses, shared noise
 * buffer, simultaneous voice capping, and zero-allocation 3D spatial listener.
 */
export function createAudioManager() {
  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let musicGain = null;
  let noiseBuffer = null;
  let activeVoices = 0;
  let unavailable = false;

  // Pre-allocated vectors for zero-allocation listener updates
  const _fwd = new THREE.Vector3();
  const _up = new THREE.Vector3();

  function applyVolumes(s = settingsStore.get()) {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(s.masterVolume, now, 0.02);
    sfxGain.gain.setTargetAtTime(s.sfxVolume, now, 0.02);
    musicGain.gain.setTargetAtTime(s.musicVolume, now, 0.02);
  }

  settingsStore.onChange(applyVolumes);

  function ensureContext() {
    if (unavailable) return null;
    if (ctx) return ctx;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        unavailable = true;
        return null;
      }
      ctx = new AudioCtx();

      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain = ctx.createGain();

      sfxGain.connect(masterGain);
      musicGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      // Pre-generate 1.5s shared white noise buffer
      const length = Math.floor(ctx.sampleRate * 1.5);
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      applyVolumes();
      return ctx;
    } catch {
      unavailable = true;
      return null;
    }
  }

  return {
    resume() {
      const c = ensureContext();
      if (!c) return;
      if (c.state === 'suspended') {
        c.resume().catch(() => {});
      }
    },

    setPaused(paused) {
      if (!ctx || !masterGain) return;
      const now = ctx.currentTime;
      const target = paused ? settingsStore.get().masterVolume * 0.2 : settingsStore.get().masterVolume;
      masterGain.gain.setTargetAtTime(target, now, 0.04);
    },

    getContext: () => ctx,
    getSfxBus: () => sfxGain,
    getMusicBus: () => musicGain,
    getNoiseBuffer: () => noiseBuffer,
    getActiveVoiceCount: () => activeVoices,

    canSpawnVoice(priority = 1) {
      if (!ctx || ctx.state !== 'running') return false;
      // Reserve top 4 voice slots for high-priority weapon/combat sounds
      const cap = priority === 0 ? MAX_VOICES - 4 : MAX_VOICES;
      return activeVoices < cap;
    },

    trackVoice(node, durationSec) {
      activeVoices += 1;
      let decremented = false;
      const done = () => {
        if (decremented) return;
        decremented = true;
        activeVoices = Math.max(0, activeVoices - 1);
      };
      if (node && 'onended' in node) {
        node.onended = done;
      }
      // Safety fallback in case onended doesn't fire
      setTimeout(done, Math.ceil((durationSec + 0.1) * 1000));
    },

    createSpatialPanner(position) {
      if (!ctx || !sfxGain) return null;
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 4;
      panner.maxDistance = 55;
      panner.rolloffFactor = 1.2;
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
      panner.connect(sfxGain);
      return panner;
    },

    updateListener(camera) {
      if (!ctx || ctx.state !== 'running') return;
      const listener = ctx.listener;
      const pos = camera.position;

      _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      _up.set(0, 1, 0).applyQuaternion(camera.quaternion);

      if (listener.positionX) {
        const now = ctx.currentTime;
        listener.positionX.setValueAtTime(pos.x, now);
        listener.positionY.setValueAtTime(pos.y, now);
        listener.positionZ.setValueAtTime(pos.z, now);
        listener.forwardX.setValueAtTime(_fwd.x, now);
        listener.forwardY.setValueAtTime(_fwd.y, now);
        listener.forwardZ.setValueAtTime(_fwd.z, now);
        listener.upX.setValueAtTime(_up.x, now);
        listener.upY.setValueAtTime(_up.y, now);
        listener.upZ.setValueAtTime(_up.z, now);
      } else if (listener.setPosition) {
        listener.setPosition(pos.x, pos.y, pos.z);
        listener.setOrientation(_fwd.x, _fwd.y, _fwd.z, _up.x, _up.y, _up.z);
      }
    },
  };
}
