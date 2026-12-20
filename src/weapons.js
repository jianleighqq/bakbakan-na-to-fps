/**
 * Data-driven weapon definitions for BakbakanNaToFPS.
 *
 * Each weapon is a plain object so future steps (shooting, recoil,
 * viewmodels, HUD ammo counters, hitscan/projectiles) can read these
 * stats directly without hardcoding weapon-specific branches.
 */
export const WEAPONS = [
  {
    id: 'pistol',
    name: 'Pistol',
    description: 'Balanced semi-auto sidearm with crisp handling and reliable accuracy.',
    damage: 25,
    fireRate: 5, // shots per second
    magazineSize: 12,
    reloadTime: 1.3, // seconds
    spread: 0.015, // radians
    pellets: 1,
    range: 80,
    automatic: false,
    color: '#38bdf8',
  },
  {
    id: 'assault-rifle',
    name: 'Assault Rifle',
    description: 'Fully automatic carbine built for sustained medium-range engagements.',
    damage: 20,
    fireRate: 10,
    magazineSize: 30,
    reloadTime: 2.0,
    spread: 0.03,
    pellets: 1,
    range: 120,
    automatic: true,
    color: '#f59e0b',
  },
  {
    id: 'shotgun',
    name: 'Shotgun',
    description: 'Close-quarters scattergun firing a heavy burst of pellets per shell.',
    damage: 14, // per pellet (8 pellets = 112 max close-range damage)
    fireRate: 1.2,
    magazineSize: 6,
    reloadTime: 2.4,
    spread: 0.09,
    pellets: 8,
    range: 45,
    automatic: false,
    color: '#ef4444',
  },
  {
    id: 'sniper-rifle',
    name: 'Sniper Rifle',
    description: 'High-caliber precision rifle with devastating single-shot stopping power.',
    damage: 95,
    fireRate: 0.8,
    magazineSize: 5,
    reloadTime: 2.8,
    spread: 0.002,
    pellets: 1,
    range: 250,
    automatic: false,
    color: '#a855f7',
  },
];

/**
 * Look up a weapon definition by its unique id.
 * @param {string} id
 * @returns {object|undefined}
 */
export function getWeaponById(id) {
  return WEAPONS.find((weapon) => weapon.id === id);
}
