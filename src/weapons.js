/**
 * Data-driven weapon definitions for BakbakanNaToFPS.
 *
 * Loadout slots:
 * - Slot 1: Primary weapon selected in menu (Assault Rifle, Shotgun, Sniper Rifle)
 * - Slot 2: Pistol (always equipped secondary)
 * - Slot 3: Knife (always equipped melee)
 *
 * Note: All 5 .glb models point along +Z in their source files, so
 * rotationOffsetDeg defaults to [0, 180, 0] to face -Z in the viewmodel.
 * muzzleOffset and ejectOffset are best-guess defaults and can be tuned via F3 -> F4.
 */

export const KNIFE_SPEED_MULTIPLIER = 1.3;

const BASE_URL = import.meta.env.BASE_URL || '/';

export const PRIMARY_WEAPONS = [
  {
    id: 'assault-rifle',
    name: 'Assault Rifle',
    slot: 1,
    type: 'gun',
    description: 'Fully automatic carbine built for sustained medium-range engagements.',
    damage: 20,
    fireRate: 10,
    magazineSize: 30,
    reloadTime: 2.0,
    drawTime: 0.35,
    spread: 0.03,
    pellets: 1,
    range: 120,
    automatic: true,
    moveSpeedMultiplier: 1.0,
    color: '#f59e0b',
    model: {
      path: `${BASE_URL}models/weapons/tactical_carbine.glb`,
      targetLength: 0.72,
      scale: 1.0,
      positionOffset: [0, -0.02, -0.05],
      rotationOffsetDeg: [0, 180, 0],
      adsPositionOffset: [0, -0.025, 0.04],
      muzzleOffset: [0, 0.03, -0.44],
      ejectOffset: [0.04, 0.03, -0.04],
    },
  },
  {
    id: 'shotgun',
    name: 'Shotgun',
    slot: 1,
    type: 'gun',
    description: 'Close-quarters scattergun firing a heavy burst of pellets per shell.',
    damage: 14, // per pellet (8 pellets = 112 max close-range damage)
    fireRate: 1.2,
    magazineSize: 6,
    reloadTime: 2.4,
    drawTime: 0.4,
    spread: 0.09,
    pellets: 8,
    range: 45,
    automatic: false,
    moveSpeedMultiplier: 0.98,
    color: '#ef4444',
    model: {
      path: `${BASE_URL}models/weapons/shotgun.glb`,
      targetLength: 0.68,
      scale: 1.0,
      positionOffset: [0, -0.01, -0.08],
      rotationOffsetDeg: [0, 180, 0],
      adsPositionOffset: [0, -0.015, 0.04],
      muzzleOffset: [0, 0.03, -0.46],
      ejectOffset: [0.04, 0.02, -0.04],
    },
  },
  {
    id: 'sniper-rifle',
    name: 'Sniper Rifle',
    slot: 1,
    type: 'gun',
    description: 'High-caliber precision rifle with devastating single-shot stopping power.',
    damage: 95,
    fireRate: 0.8,
    magazineSize: 5,
    reloadTime: 2.8,
    drawTime: 0.5,
    spread: 0.002,
    pellets: 1,
    range: 250,
    automatic: false,
    moveSpeedMultiplier: 0.9,
    color: '#a855f7',
    model: {
      path: `${BASE_URL}models/weapons/sniper_rifle.glb`,
      targetLength: 1.05,
      scale: 1.0,
      positionOffset: [0, -0.02, -0.14],
      rotationOffsetDeg: [0, 180, 0],
      adsPositionOffset: [0, -0.02, 0.02],
      muzzleOffset: [0, 0.03, -0.68],
      ejectOffset: [0.05, 0.03, -0.05],
    },
  },
];

export const PISTOL_WEAPON = {
  id: 'pistol',
  name: 'Pistol',
  slot: 2,
  type: 'gun',
  description: 'Balanced semi-auto sidearm with crisp handling and reliable accuracy.',
  damage: 25,
  fireRate: 5, // shots per second
  magazineSize: 12,
  reloadTime: 1.3, // seconds
  drawTime: 0.25,
  spread: 0.015, // radians
  pellets: 1,
  range: 80,
  automatic: false,
  moveSpeedMultiplier: 1.02,
  color: '#38bdf8',
  model: {
    path: `${BASE_URL}models/weapons/pistol.glb`,
    targetLength: 0.26,
    scale: 1.0,
    positionOffset: [0, -0.01, -0.02],
    rotationOffsetDeg: [0, 180, 0],
    adsPositionOffset: [0, -0.015, 0.03],
    muzzleOffset: [0, 0.03, -0.17],
    ejectOffset: [0.03, 0.03, -0.02],
  },
};

export const KNIFE_WEAPON = {
  id: 'knife',
  name: 'Combat Knife',
  slot: 3,
  type: 'melee',
  description: 'Curved tactical karambit for fast close-quarters slashes and heavy backstabs.',
  damage: 50,
  heavyDamage: 90,
  attackRate: 1.6, // slashes per second
  heavyAttackRate: 0.85,
  meleeRange: 2.2,
  heavyMeleeRange: 2.6,
  meleeArc: 60, // degrees
  backstabMultiplier: 2,
  drawTime: 0.22,
  moveSpeedMultiplier: KNIFE_SPEED_MULTIPLIER,
  color: '#22d3ee',
  model: {
    path: `${BASE_URL}models/weapons/karambit.glb`,
    targetLength: 0.24,
    scale: 1.0,
    positionOffset: [0, -0.02, -0.02],
    rotationOffsetDeg: [10, 180, -15],
    muzzleOffset: [0, 0, -0.16],
    ejectOffset: [0, 0, 0],
  },
};

export const WEAPONS = [...PRIMARY_WEAPONS, PISTOL_WEAPON, KNIFE_WEAPON];

/**
 * Look up a weapon definition by its unique id.
 * @param {string} id
 * @returns {object|undefined}
 */
export function getWeaponById(id) {
  return WEAPONS.find((weapon) => weapon.id === id);
}

/**
 * Build the 3-slot loadout array from a chosen primary weapon.
 * @param {object} primaryWeapon
 * @returns {Array<object>}
 */
export function buildLoadout(primaryWeapon) {
  const primary =
    PRIMARY_WEAPONS.find((w) => w.id === primaryWeapon?.id) || PRIMARY_WEAPONS[0];
  return [primary, PISTOL_WEAPON, KNIFE_WEAPON];
}
