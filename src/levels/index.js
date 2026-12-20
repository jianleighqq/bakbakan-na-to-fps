import defaultLevel from './defaultLevel.json';
import warehouseLevel from './warehouseLevel.json';
import catwalksLevel from './catwalksLevel.json';
import { validateAndNormalizeLevel } from './levelSchema.js';

const STORAGE_SELECTED_KEY = 'bakbakan_fps_selected_level';
const STORAGE_CUSTOM_KEY = 'bakbakan_fps_custom_levels';

export const BUILT_IN_LEVELS = [
  validateAndNormalizeLevel(defaultLevel, defaultLevel),
  validateAndNormalizeLevel(warehouseLevel, defaultLevel),
  validateAndNormalizeLevel(catwalksLevel, defaultLevel),
];

export function getDefaultLevel() {
  return BUILT_IN_LEVELS[0];
}

export function getCustomLevels() {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((lvl) => ({
      ...validateAndNormalizeLevel(lvl, BUILT_IN_LEVELS[0]),
      isCustom: true,
    }));
  } catch {
    return [];
  }
}

export function saveCustomLevel(level) {
  const normalized = {
    ...validateAndNormalizeLevel(level, BUILT_IN_LEVELS[0]),
    isCustom: true,
  };
  try {
    const existing = getCustomLevels().filter((l) => l.id !== normalized.id);
    existing.push(normalized);
    localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

export function getAllLevels() {
  return [...BUILT_IN_LEVELS, ...getCustomLevels()];
}

export function getLevelById(id) {
  return getAllLevels().find((l) => l.id === id) || BUILT_IN_LEVELS[0];
}

export function getSelectedLevelId() {
  try {
    return localStorage.getItem(STORAGE_SELECTED_KEY) || BUILT_IN_LEVELS[0].id;
  } catch {
    return BUILT_IN_LEVELS[0].id;
  }
}

export function setSelectedLevelId(id) {
  try {
    localStorage.setItem(STORAGE_SELECTED_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

export function getSelectedLevel() {
  return getLevelById(getSelectedLevelId());
}
