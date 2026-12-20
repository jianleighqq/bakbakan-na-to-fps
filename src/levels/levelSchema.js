/**
 * Level Layout Schema & Validator
 *
 * Validates, clamps, and normalizes level JSON objects so corrupted or
 * user-imported files never crash the game.
 */

export const LEVEL_SCHEMA_VERSION = 1;
export const GRID_SNAP = 0.5;
export const MIN_ARENA_SIZE = 24;
export const MAX_ARENA_SIZE = 100;
export const MAX_PIECES = 300;
export const MAX_POINT_LIGHTS = 8;

export const MATERIAL_PRESETS = ['metal', 'concrete', 'neon-trim', 'crate'];

export const DEFAULT_THEME = {
  floorBaseColor: '#0b1220',
  floorTileColor: '#0f182b',
  floorGridColor: '#38bdf8',
  wallColor: '#131d33',
  crateColor: '#1e293b',
  pillarColor: '#0f172a',
  coverColor: '#1b2842',
  platformColor: '#162238',
  trimColor: '#38bdf8',
  fogColor: '#071020',
  fogNear: 22,
  fogFar: 68,
  skyTopColor: '#02050d',
  skyMidColor: '#071124',
  skyBottomColor: '#0d223d',
  ambientColor: '#7dd3fc',
  ambientGroundColor: '#0b1120',
  ambientIntensity: 0.6,
  dirColor: '#e0f2fe',
  dirIntensity: 1.4,
  dustColor: '#38bdf8',
};

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function validHex(v, fallback) {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
}

function snapRot90(deg) {
  const n = Number(deg) || 0;
  const snapped = Math.round(n / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

function vec3Array(arr, fallback) {
  if (!Array.isArray(arr) || arr.length < 3) return [...fallback];
  return [
    clampNum(arr[0], -200, 200, fallback[0]),
    clampNum(arr[1], -20, 100, fallback[1]),
    clampNum(arr[2], -200, 200, fallback[2]),
  ];
}

/**
 * Validate and normalize a raw layout object. Falls back to `fallbackLevel`
 * if the structure is invalid.
 */
export function validateAndNormalizeLevel(raw, fallbackLevel) {
  try {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pieces)) {
      console.warn('[LevelValidator] Invalid level layout; falling back to default.');
      return structuredClone(fallbackLevel);
    }

    const arenaSize = Math.round(
      clampNum(raw.arenaSize, MIN_ARENA_SIZE, MAX_ARENA_SIZE, 60) / 2
    ) * 2;
    const half = arenaSize / 2;

    const rawTheme = raw.theme && typeof raw.theme === 'object' ? raw.theme : {};
    const theme = {
      floorBaseColor: validHex(rawTheme.floorBaseColor, DEFAULT_THEME.floorBaseColor),
      floorTileColor: validHex(rawTheme.floorTileColor, DEFAULT_THEME.floorTileColor),
      floorGridColor: validHex(rawTheme.floorGridColor, DEFAULT_THEME.floorGridColor),
      wallColor: validHex(rawTheme.wallColor, DEFAULT_THEME.wallColor),
      crateColor: validHex(rawTheme.crateColor, DEFAULT_THEME.crateColor),
      pillarColor: validHex(rawTheme.pillarColor, DEFAULT_THEME.pillarColor),
      coverColor: validHex(rawTheme.coverColor, DEFAULT_THEME.coverColor),
      platformColor: validHex(rawTheme.platformColor, DEFAULT_THEME.platformColor),
      trimColor: validHex(rawTheme.trimColor, DEFAULT_THEME.trimColor),
      fogColor: validHex(rawTheme.fogColor, DEFAULT_THEME.fogColor),
      fogNear: clampNum(rawTheme.fogNear, 5, 120, DEFAULT_THEME.fogNear),
      fogFar: clampNum(rawTheme.fogFar, 20, 200, DEFAULT_THEME.fogFar),
      skyTopColor: validHex(rawTheme.skyTopColor, DEFAULT_THEME.skyTopColor),
      skyMidColor: validHex(rawTheme.skyMidColor, DEFAULT_THEME.skyMidColor),
      skyBottomColor: validHex(rawTheme.skyBottomColor, DEFAULT_THEME.skyBottomColor),
      ambientColor: validHex(rawTheme.ambientColor, DEFAULT_THEME.ambientColor),
      ambientGroundColor: validHex(rawTheme.ambientGroundColor, DEFAULT_THEME.ambientGroundColor),
      ambientIntensity: clampNum(rawTheme.ambientIntensity, 0.1, 3, DEFAULT_THEME.ambientIntensity),
      dirColor: validHex(rawTheme.dirColor, DEFAULT_THEME.dirColor),
      dirIntensity: clampNum(rawTheme.dirIntensity, 0.1, 4, DEFAULT_THEME.dirIntensity),
      dustColor: validHex(rawTheme.dustColor, DEFAULT_THEME.dustColor),
    };

    const pieces = [];
    let lightCount = 0;

    for (let i = 0; i < raw.pieces.length && pieces.length < MAX_PIECES; i++) {
      const p = raw.pieces[i];
      if (!p || typeof p !== 'object' || typeof p.type !== 'string') continue;

      if (p.type === 'light') {
        if (lightCount >= MAX_POINT_LIGHTS) continue;
        lightCount += 1;
        pieces.push({
          type: 'light',
          position: vec3Array(p.position, [0, 4, 0]),
          color: validHex(p.color, '#38bdf8'),
          intensity: clampNum(p.intensity, 0.5, 40, 12),
          range: clampNum(p.range, 4, 50, 20),
          effect: ['none', 'pulse', 'blink', 'flicker'].includes(p.effect) ? p.effect : 'pulse',
        });
      } else if (p.type === 'box') {
        const size = vec3Array(p.size, [2, 1.2, 2]).map((s, idx) =>
          clampNum(s, 0.2, idx === 1 ? 20 : arenaSize + 4, 2)
        );
        pieces.push({
          type: 'box',
          role: typeof p.role === 'string' ? p.role : 'crate',
          position: vec3Array(p.position, [0, 0, 0]),
          size,
          rotationY: snapRot90(p.rotationY),
          color: p.color ? validHex(p.color, theme.crateColor) : null,
          materialPreset: MATERIAL_PRESETS.includes(p.materialPreset) ? p.materialPreset : 'crate',
        });
      } else if (p.type === 'ramp' || p.type === 'stairs') {
        pieces.push({
          type: p.type,
          position: vec3Array(p.position, [0, 0, 0]),
          width: clampNum(p.width, 1, 24, 5),
          length: clampNum(p.length, 1.5, 30, 8),
          height: clampNum(p.height, 0.4, 10, 2),
          steps: p.type === 'stairs' ? Math.round(clampNum(p.steps, 3, 24, 8)) : undefined,
          direction: ['x+', 'x-', 'z+', 'z-'].includes(p.direction) ? p.direction : 'x+',
          color: p.color ? validHex(p.color, theme.platformColor) : null,
          materialPreset: MATERIAL_PRESETS.includes(p.materialPreset) ? p.materialPreset : 'metal',
        });
      } else if (p.type === 'decoration') {
        pieces.push({
          type: 'decoration',
          kind: ['ring', 'strip', 'sign'].includes(p.kind) ? p.kind : 'strip',
          position: vec3Array(p.position, [0, 2, 0]),
          size: vec3Array(p.size, [1.9, 0.16, 1.9]),
          rotationY: snapRot90(p.rotationY),
          scale: clampNum(p.scale, 0.2, 5, 1),
          color: validHex(p.color, theme.trimColor),
          animated: Boolean(p.animated),
        });
      }
    }

    const playerSpawns = Array.isArray(raw.playerSpawns) && raw.playerSpawns.length > 0
      ? raw.playerSpawns.map((sp) => ({
          position: [
            clampNum(sp?.position?.[0], -half + 1.5, half - 1.5, -18),
            clampNum(sp?.position?.[1], 0, 20, 0),
            clampNum(sp?.position?.[2], -half + 1.5, half - 1.5, 0),
          ],
          yaw: clampNum(sp?.yaw, -Math.PI * 2, Math.PI * 2, -Math.PI / 2),
        }))
      : [{ position: [-Math.min(18, half - 3), 0, 0], yaw: -Math.PI / 2 }];

    const enemySpawns = Array.isArray(raw.enemySpawns)
      ? raw.enemySpawns.map((ep) => ({
          position: [
            clampNum(ep?.position?.[0], -half + 1.5, half - 1.5, 0),
            clampNum(ep?.position?.[1], 0, 20, 0),
            clampNum(ep?.position?.[2], -half + 1.5, half - 1.5, 0),
          ],
          weight: clampNum(ep?.weight, 0.1, 10, 1),
        }))
      : [];

    return {
      version: LEVEL_SCHEMA_VERSION,
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : 'custom-level',
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Custom Arena',
      arenaSize,
      theme,
      playerSpawns,
      enemySpawns,
      pieces,
    };
  } catch (err) {
    console.warn('[LevelValidator] Failed to parse level; falling back to default.', err);
    return structuredClone(fallbackLevel);
  }
}
