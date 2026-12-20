/**
 * Data-driven weapon definitions for BakbakanNaToFPS.
 *
 * Loadout slots:
 * - Slot 1: Primary weapon selected in menu (Assault Rifle, Shotgun, Sniper Rifle)
 * - Slot 2: Pistol (always equipped secondary)
 * - Slot 3: Knife (always equipped melee)
 */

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
};

export const KNIFE_WEAPON = {
  id: 'knife',
  name: 'Combat Knife',
  slot: 3,
  type: 'melee',
  description: 'Fast tactical blade for silent close-quarters slashes and heavy backstabs.',
  damage: 50,
  heavyDamage: 90,
  attackRate: 1.6, // slashes per second
  heavyAttackRate: 0.85,
  meleeRange: 2.2,
  heavyMeleeRange: 2.6,
  meleeArc: 60, // degrees
  backstabMultiplier: 2,
  drawTime: 0.22,
  moveSpeedMultiplier: 1.15,
  color: '#22d3ee',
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
