/**
 * Central Settings Store
 *
 * Single source of truth for audio, controls, HUD, and graphics settings.
 * Persists to localStorage with validation so corrupted data cannot break startup.
 */

const STORAGE_KEY = 'bakbakan_fps_settings_v1';

export const DEFAULT_SETTINGS = {
  qualityPreset: 'medium',
  masterVolume: 0.8,
  sfxVolume: 0.85,
  musicVolume: 0.45,
  mouseSensitivity: 1.0,
  adsSensitivity: 0.55,
  fov: 75,
  invertY: false,
  toggleCrouch: false,
  scrollSwitchWeapons: true,
  showFps: false,
  screenShake: 'normal', // 'off' | 'low' | 'normal' | 'high'
  postProcessing: true,
  shadows: true,
  particleDensity: 'medium', // 'low' | 'medium' | 'high'
  crosshairColor: '#f8fafc',
};

const QUALITY_PRESETS = {
  low: {
    shadows: false,
    postProcessing: false,
    particleDensity: 'low',
  },
  medium: {
    shadows: true,
    postProcessing: true,
    particleDensity: 'medium',
  },
  high: {
    shadows: true,
    postProcessing: true,
    particleDensity: 'high',
  },
};

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function oneOf(val, allowed, fallback) {
  return allowed.includes(val) ? val : fallback;
}

function sanitizeSettings(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  return {
    qualityPreset: oneOf(raw.qualityPreset, ['low', 'medium', 'high', 'custom'], DEFAULT_SETTINGS.qualityPreset),
    masterVolume: clampNum(raw.masterVolume, 0, 1, DEFAULT_SETTINGS.masterVolume),
    sfxVolume: clampNum(raw.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    musicVolume: clampNum(raw.musicVolume, 0, 1, DEFAULT_SETTINGS.musicVolume),
    mouseSensitivity: clampNum(raw.mouseSensitivity, 0.2, 3.0, DEFAULT_SETTINGS.mouseSensitivity),
    adsSensitivity: clampNum(raw.adsSensitivity, 0.15, 1.0, DEFAULT_SETTINGS.adsSensitivity),
    fov: clampNum(raw.fov, 60, 110, DEFAULT_SETTINGS.fov),
    invertY: typeof raw.invertY === 'boolean' ? raw.invertY : DEFAULT_SETTINGS.invertY,
    toggleCrouch:
      typeof raw.toggleCrouch === 'boolean'
        ? raw.toggleCrouch
        : DEFAULT_SETTINGS.toggleCrouch,
    scrollSwitchWeapons:
      typeof raw.scrollSwitchWeapons === 'boolean'
        ? raw.scrollSwitchWeapons
        : DEFAULT_SETTINGS.scrollSwitchWeapons,
    showFps: typeof raw.showFps === 'boolean' ? raw.showFps : DEFAULT_SETTINGS.showFps,
    screenShake: oneOf(raw.screenShake, ['off', 'low', 'normal', 'high'], DEFAULT_SETTINGS.screenShake),
    postProcessing: typeof raw.postProcessing === 'boolean' ? raw.postProcessing : DEFAULT_SETTINGS.postProcessing,
    shadows: typeof raw.shadows === 'boolean' ? raw.shadows : DEFAULT_SETTINGS.shadows,
    particleDensity: oneOf(raw.particleDensity, ['low', 'medium', 'high'], DEFAULT_SETTINGS.particleDensity),
    crosshairColor:
      typeof raw.crosshairColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.crosshairColor)
        ? raw.crosshairColor
        : DEFAULT_SETTINGS.crosshairColor,
  };
}

function loadSavedSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function createSettingsStore() {
  let state = loadSavedSettings();
  const listeners = new Set();

  function notify() {
    for (const fn of listeners) {
      fn(state);
    }
  }

  return {
    get: () => state,

    set(partial) {
      state = sanitizeSettings({ ...state, ...partial });
      saveSettings(state);
      notify();
    },

    applyPreset(presetName) {
      const preset = QUALITY_PRESETS[presetName];
      if (!preset) return;
      state = sanitizeSettings({
        ...state,
        qualityPreset: presetName,
        ...preset,
      });
      saveSettings(state);
      notify();
    },

    reset() {
      state = { ...DEFAULT_SETTINGS };
      saveSettings(state);
      notify();
    },

    onChange(handler) {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },

    getShakeScale() {
      if (state.screenShake === 'off') return 0;
      if (state.screenShake === 'low') return 0.5;
      if (state.screenShake === 'high') return 1.6;
      return 1.0;
    },

    getParticleScale() {
      if (state.particleDensity === 'low') return 0.35;
      if (state.particleDensity === 'high') return 1.0;
      return 0.7;
    },
  };
}

export const settingsStore = createSettingsStore();
