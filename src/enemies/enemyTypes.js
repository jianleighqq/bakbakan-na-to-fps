/**
 * Data-driven enemy definitions for BakbakanNaToFPS.
 *
 * Each enemy type is a plain object so AI, models, wave spawning, and
 * navigation edge filtering can read stats without hardcoded branches.
 */
export const ENEMY_TYPES = [
  {
    id: 'grunt',
    name: 'Grunt',
    health: 100,
    speed: 4.5,
    damage: 15,
    attackRange: 2.0,
    attackCooldown: 1.1,
    scoreValue: 100,
    color: '#ef4444',
    scale: 1.0,
    behavior: 'melee',
    maxJumpHeight: 1.65,
    allowedEdgeTypes: ['WALK', 'JUMP_UP', 'DROP_DOWN'],
  },
  {
    id: 'runner',
    name: 'Runner',
    health: 55,
    speed: 8.2,
    damage: 10,
    attackRange: 1.8,
    attackCooldown: 0.75,
    scoreValue: 120,
    color: '#f97316',
    scale: 0.88,
    behavior: 'melee',
    maxJumpHeight: 2.1,
    allowedEdgeTypes: ['WALK', 'JUMP_UP', 'DROP_DOWN'],
  },
  {
    id: 'shooter',
    name: 'Shooter',
    health: 80,
    speed: 3.8,
    damage: 12,
    attackRange: 24,
    preferredRange: 14,
    attackCooldown: 1.8,
    projectileSpeed: 18,
    scoreValue: 150,
    color: '#a855f7',
    scale: 1.02,
    behavior: 'ranged',
    maxJumpHeight: 1.65,
    allowedEdgeTypes: ['WALK', 'JUMP_UP', 'DROP_DOWN'],
  },
  {
    id: 'boss-grunt',
    name: 'Titan Grunt',
    health: 450,
    speed: 3.3,
    damage: 28,
    attackRange: 2.6,
    attackCooldown: 1.35,
    scoreValue: 500,
    color: '#e11d48',
    scale: 1.65,
    behavior: 'melee',
    isBoss: true,
    maxJumpHeight: 0,
    // Boss cannot jump and must use ramps or drop down
    allowedEdgeTypes: ['WALK', 'DROP_DOWN'],
  },
];

/**
 * Look up an enemy definition by id.
 * @param {string} id
 * @returns {object|undefined}
 */
export function getEnemyTypeById(id) {
  return ENEMY_TYPES.find((t) => t.id === id);
}
