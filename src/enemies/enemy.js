import * as THREE from 'three';
import { moveAndCollide } from '../collision.js';

export const ENEMY_STATES = {
  SPAWNING: 'SPAWNING',
  CHASING: 'CHASING',
  ATTACKING: 'ATTACKING',
  DEAD: 'DEAD',
};

const ENEMY_RADIUS = 0.45;
const ENEMY_HEIGHT = 1.9;
const SPAWN_DURATION = 0.35;
const DEATH_DURATION = 0.75;
const TURN_SPEED = 8.5;

// Reusable scratch vectors (shared across all enemies to avoid per-frame allocations)
const _toPlayer = new THREE.Vector3();
const _steerDir = new THREE.Vector3();
const _sepDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _losRaycaster = new THREE.Raycaster();

/**
 * Check if a 2D point (x, z) is inside any solid obstacle collider.
 */
function isPointBlocked(x, z, radius, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') continue;
    if (col.maxY <= 0.25 || col.minY >= 1.8) continue;
    if (
      x + radius > col.minX &&
      x - radius < col.maxX &&
      z + radius > col.minZ &&
      z - radius < col.maxZ
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Steer around obstacles using short forward/angled feelers.
 */
function computeObstacleAvoidance(pos, desiredX, desiredZ, colliders, outVec) {
  const probeDist = 1.75;
  if (!isPointBlocked(pos.x + desiredX * probeDist, pos.z + desiredZ * probeDist, ENEMY_RADIUS + 0.15, colliders)) {
    outVec.set(desiredX, 0, desiredZ);
    return;
  }

  const baseAngle = Math.atan2(desiredZ, desiredX);
  const offsets = [0.65, -0.65, 1.25, -1.25, 1.8, -1.8];
  for (let i = 0; i < offsets.length; i++) {
    const ang = baseAngle + offsets[i];
    const tx = Math.cos(ang);
    const tz = Math.sin(ang);
    if (!isPointBlocked(pos.x + tx * probeDist, pos.z + tz * probeDist, ENEMY_RADIUS + 0.15, colliders)) {
      outVec.set(tx, 0, tz);
      return;
    }
  }

  outVec.set(desiredX, 0, desiredZ);
}

/**
 * Shortest-angle interpolation for smooth enemy turning.
 */
function lerpAngle(current, target, t) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

/**
 * Create a single enemy controller instance.
 */
export function createEnemy({ id, type, model, spawnPos }) {
  const position = spawnPos.clone();
  const velocity = new THREE.Vector3(0, 0, 0);
  const knockbackVel = new THREE.Vector3(0, 0, 0);

  let state = ENEMY_STATES.SPAWNING;
  let health = type.health;
  let yaw = 0;

  let stateTimer = 0;
  let attackCooldown = 0.4;
  let attackAnim = 0;
  let hitFlash = 0;

  // Stuck detection state
  let stuckTimer = 0;
  let lastCheckX = position.x;
  let lastCheckZ = position.z;
  let detourTimer = 0;
  let detourSign = Math.random() < 0.5 ? 1 : -1;
  let strafeSign = Math.random() < 0.5 ? 1 : -1;

  model.root.position.copy(position);

  return {
    id,
    type,
    model,

    getState: () => state,
    isAlive: () => state !== ENEMY_STATES.DEAD,
    isFinished: () => state === ENEMY_STATES.DEAD && stateTimer >= DEATH_DURATION,
    getHealth: () => health,
    getPosition: () => position,

    applyDamage(amount, hitDir) {
      if (state === ENEMY_STATES.DEAD) return false;

      health -= amount;
      hitFlash = 1.0;

      // Subtle knockback impulse
      if (hitDir) {
        knockbackVel.x += hitDir.x * 3.5;
        knockbackVel.z += hitDir.z * 3.5;
      }

      if (health <= 0) {
        health = 0;
        state = ENEMY_STATES.DEAD;
        stateTimer = 0;
        return true; // Killed
      }
      return false;
    },

    update(dt, { player, arena, enemies, onSpawnProjectile, onAttack }) {
      stateTimer += dt;
      attackCooldown = Math.max(0, attackCooldown - dt);
      hitFlash = Math.max(0, hitFlash - dt * 6.5);
      attackAnim = Math.max(0, attackAnim - dt * 3.5);

      // Decay knockback
      const kbDecay = Math.exp(-10 * dt);
      knockbackVel.multiplyScalar(kbDecay);

      if (state === ENEMY_STATES.SPAWNING) {
        const progress = Math.min(1, stateTimer / SPAWN_DURATION);
        model.updateAnimation(dt, {
          state,
          speed: 0,
          attackAnim: 0,
          hitFlash,
          spawnProgress: progress,
          deathProgress: 0,
          hpRatio: health / type.health,
        });
        if (stateTimer >= SPAWN_DURATION) {
          state = ENEMY_STATES.CHASING;
          stateTimer = 0;
        }
        return;
      }

      if (state === ENEMY_STATES.DEAD) {
        const deathProgress = Math.min(1, stateTimer / DEATH_DURATION);
        model.updateAnimation(dt, {
          state,
          speed: 0,
          attackAnim: 0,
          hitFlash,
          spawnProgress: 1,
          deathProgress,
          hpRatio: 0,
        });
        return;
      }

      // Vector from enemy to player on XZ plane
      const playerPos = player.getPosition();
      _toPlayer.set(playerPos.x - position.x, 0, playerPos.z - position.z);
      const distToPlayer = _toPlayer.length();
      if (distToPlayer > 0.001) {
        _toPlayer.multiplyScalar(1 / distToPlayer);
      }

      // Smoothly face the player
      const targetYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      yaw = lerpAngle(yaw, targetYaw, dt * TURN_SPEED);
      model.root.rotation.y = yaw;

      // Separation steering from nearby alive enemies
      _sepDir.set(0, 0, 0);
      for (let i = 0; i < enemies.length; i++) {
        const other = enemies[i];
        if (other.id === id || !other.isAlive()) continue;
        const oPos = other.getPosition();
        const dx = position.x - oPos.x;
        const dz = position.z - oPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < 1.96) {
          const d = Math.sqrt(dSq);
          const push = (1.4 - d) / 1.4;
          _sepDir.x += (dx / d) * push;
          _sepDir.z += (dz / d) * push;
        }
      }

      // Determine desired movement & attack behavior
      let moveWeight = 1.0;

      if (type.behavior === 'melee') {
        if (distToPlayer <= type.attackRange) {
          state = ENEMY_STATES.ATTACKING;
          moveWeight = 0.15;
          if (attackCooldown <= 0) {
            attackCooldown = type.attackCooldown;
            attackAnim = 1.0;
            player.takeDamage(type.damage, position);
            if (onAttack) onAttack(position, type.id);
          }
        } else {
          state = ENEMY_STATES.CHASING;
        }
      } else {
        // Ranged (Shooter): keep preferred distance, strafe, and fire with LOS
        const preferred = type.preferredRange || 14;
        if (distToPlayer <= type.attackRange) {
          // Check line of sight to player chest
          _rayOrigin.set(position.x, position.y + 1.4, position.z);
          _rayDir.set(
            playerPos.x - position.x,
            playerPos.y + 1.2 - (position.y + 1.4),
            playerPos.z - position.z
          );
          const losDist = _rayDir.length();
          _rayDir.normalize();

          _losRaycaster.set(_rayOrigin, _rayDir);
          _losRaycaster.far = losDist;
          const wallHits = _losRaycaster.intersectObjects(arena.meshes, false);
          const hasLOS = wallHits.length === 0;

          if (hasLOS && attackCooldown <= 0) {
            state = ENEMY_STATES.ATTACKING;
            attackCooldown = type.attackCooldown;
            attackAnim = 1.0;
            onSpawnProjectile(_rayOrigin, _rayDir, type);
            if (onAttack) onAttack(position, type.id);
          } else {
            state = ENEMY_STATES.CHASING;
          }

          // Strafe sideways if near preferred range, or back up if too close
          if (distToPlayer < preferred * 0.65) {
            _toPlayer.multiplyScalar(-0.7);
          } else if (distToPlayer <= preferred * 1.15 && hasLOS) {
            // Pure strafe
            const sx = -_toPlayer.z * strafeSign;
            const sz = _toPlayer.x * strafeSign;
            _toPlayer.set(sx, 0, sz);
            moveWeight = 0.65;
          }
        } else {
          state = ENEMY_STATES.CHASING;
        }
      }

      // Obstacle avoidance + stuck-detection detour
      if (detourTimer > 0) {
        detourTimer -= dt;
        const detX = -_toPlayer.z * detourSign;
        const detZ = _toPlayer.x * detourSign;
        _steerDir.set(detX, 0, detZ);
      } else {
        computeObstacleAvoidance(position, _toPlayer.x, _toPlayer.z, arena.colliders, _steerDir);
      }

      // Combine steering + separation
      const moveX = _steerDir.x * moveWeight + _sepDir.x * 1.6;
      const moveZ = _steerDir.z * moveWeight + _sepDir.z * 1.6;
      const moveLen = Math.hypot(moveX, moveZ);

      if (moveLen > 0.001) {
        velocity.x = (moveX / moveLen) * type.speed * moveWeight + knockbackVel.x;
        velocity.z = (moveZ / moveLen) * type.speed * moveWeight + knockbackVel.z;
      } else {
        velocity.x = knockbackVel.x;
        velocity.z = knockbackVel.z;
      }

      // Gravity
      velocity.y -= 20 * dt;

      // Move & resolve against arena AABBs
      moveAndCollide(position, velocity, dt, {
        radius: ENEMY_RADIUS,
        height: ENEMY_HEIGHT,
        colliders: arena.colliders,
        arenaHalfSize: arena.arenaHalfSize,
      });

      // Stuck detection while actively trying to move
      if (moveWeight > 0.5 && detourTimer <= 0) {
        stuckTimer += dt;
        if (stuckTimer >= 1.0) {
          const moved = Math.hypot(position.x - lastCheckX, position.z - lastCheckZ);
          if (moved < 0.35) {
            detourTimer = 0.85;
            detourSign = -detourSign;
          }
          stuckTimer = 0;
          lastCheckX = position.x;
          lastCheckZ = position.z;
        }
      } else {
        stuckTimer = 0;
        lastCheckX = position.x;
        lastCheckZ = position.z;
      }

      model.root.position.copy(position);

      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      model.updateAnimation(dt, {
        state,
        speed: horizSpeed,
        attackAnim,
        hitFlash,
        spawnProgress: 1,
        deathProgress: 0,
        hpRatio: health / type.health,
      });
    },
  };
}
