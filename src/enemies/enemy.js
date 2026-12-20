import * as THREE from 'three';
import { moveAndCollide } from '../collision.js';
import { EDGE_DROP_DOWN, EDGE_JUMP_UP, EDGE_WALK } from '../navigation/navGrid.js';

export const ENEMY_STATES = {
  SPAWNING: 'SPAWNING',
  CHASING: 'CHASING',
  JUMPING: 'JUMPING',
  FALLING: 'FALLING',
  LANDING: 'LANDING',
  ATTACKING: 'ATTACKING',
  DEAD: 'DEAD',
};

const ENEMY_RADIUS = 0.45;
const ENEMY_HEIGHT = 1.9;
const GRAVITY = 20;
const SPAWN_DURATION = 0.35;
const DEATH_DURATION = 0.75;
const JUMP_ANTICIPATION = 0.1;
const LANDING_RECOVERY = 0.12;
const MELEE_VERTICAL_TOLERANCE = 1.6;
const TURN_SPEED = 8.5;

// Reusable scratch vectors (shared across all enemies to avoid per-frame allocations)
const _desiredDir = new THREE.Vector3();
const _sepDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _losRaycaster = new THREE.Raycaster();

/**
 * Shortest-angle interpolation for smooth enemy turning.
 */
function lerpAngle(current, target, t) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

/**
 * Check if a straight 2D line at height `y` is free of blocking box colliders.
 */
function hasClearGroundLine(x0, z0, x1, z1, y, colliders) {
  const steps = 4;
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = x0 + (x1 - x0) * t;
    const pz = z0 + (z1 - z0) * t;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      if (col.type === 'ramp') continue;
      if (y + ENEMY_HEIGHT > col.minY + 0.15 && y + 0.15 < col.maxY) {
        if (
          px + ENEMY_RADIUS > col.minX &&
          px - ENEMY_RADIUS < col.maxX &&
          pz + ENEMY_RADIUS > col.minZ &&
          pz - ENEMY_RADIUS < col.maxZ
        ) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Create a single enemy controller instance.
 */
export function createEnemy({ id, type, model, spawnPos }) {
  const position = spawnPos.clone();
  const velocity = new THREE.Vector3(0, 0, 0);
  const knockbackVel = new THREE.Vector3(0, 0, 0);
  const nextTargetPos = spawnPos.clone();

  let state = ENEMY_STATES.SPAWNING;
  let health = type.health;
  let yaw = 0;
  let grounded = true;

  let stateTimer = 0;
  let attackCooldown = 0.4;
  let attackAnim = 0;
  let hitFlash = 0;

  // Jump ballistic state
  let jumpAnticipating = false;
  let jumpTimer = 0;
  let jumpTargetX = 0;
  let jumpTargetY = 0;
  let jumpTargetZ = 0;
  let jumpVx = 0;
  let jumpVz = 0;

  // Shooter LOS cache
  let losTimer = Math.random() * 0.5;
  let hasLOS = false;
  let strafeSign = Math.random() < 0.5 ? 1 : -1;

  // Stuck detection state
  let stuckTimer = 0;
  let totalStuckTimer = 0;
  let lastCheckX = position.x;
  let lastCheckZ = position.z;
  let sidestepTimer = 0;
  let sidestepSign = Math.random() < 0.5 ? 1 : -1;

  model.root.position.copy(position);

  function launchBallisticJump() {
    const dx = jumpTargetX - position.x;
    const dz = jumpTargetZ - position.z;
    const dy = jumpTargetY - position.y;
    const apexHeight = Math.max(0.45, dy + 0.45);
    const vy = Math.sqrt(2 * GRAVITY * apexHeight);
    const disc = Math.max(0, vy * vy - 2 * GRAVITY * dy);
    const tFlight = Math.max(0.2, (vy + Math.sqrt(disc)) / GRAVITY);

    jumpVx = dx / tFlight;
    jumpVz = dz / tFlight;
    velocity.set(jumpVx, vy, jumpVz);
    grounded = false;
    jumpAnticipating = false;
  }

  return {
    id,
    type,
    model,

    getState: () => state,
    isAlive: () => state !== ENEMY_STATES.DEAD,
    isJumping: () => state === ENEMY_STATES.JUMPING,
    isFinished: () => state === ENEMY_STATES.DEAD && stateTimer >= DEATH_DURATION,
    getHealth: () => health,
    getPosition: () => position,
    getNextTargetPos: () => nextTargetPos,

    applyDamage(amount, hitDir) {
      if (state === ENEMY_STATES.DEAD) return false;

      health -= amount;
      hitFlash = 1.0;

      if (hitDir && state !== ENEMY_STATES.JUMPING) {
        knockbackVel.x += hitDir.x * 3.5;
        knockbackVel.z += hitDir.z * 3.5;
      }

      if (health <= 0) {
        health = 0;
        state = ENEMY_STATES.DEAD;
        stateTimer = 0;
        return true;
      }
      return false;
    },

    update(dt, { player, arena, enemies, navGrid, flowField, debugMode, onSpawnProjectile, onAttack }) {
      stateTimer += dt;
      attackCooldown = Math.max(0, attackCooldown - dt);
      hitFlash = Math.max(0, hitFlash - dt * 6.5);
      attackAnim = Math.max(0, attackAnim - dt * 3.5);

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

      if (state === ENEMY_STATES.LANDING) {
        if (stateTimer >= LANDING_RECOVERY) {
          state = ENEMY_STATES.CHASING;
          stateTimer = 0;
        }
        model.updateAnimation(dt, {
          state,
          speed: 0,
          attackAnim,
          hitFlash,
          spawnProgress: 1,
          deathProgress: 0,
          hpRatio: health / type.health,
        });
        return;
      }

      const playerPos = player.getPosition();

      // Handle JUMPING state (anticipation crouch -> ballistic arc)
      if (state === ENEMY_STATES.JUMPING) {
        if (jumpAnticipating) {
          jumpTimer += dt;
          if (jumpTimer >= JUMP_ANTICIPATION) {
            launchBallisticJump();
          }
          model.updateAnimation(dt, {
            state: ENEMY_STATES.LANDING, // crouch squash
            speed: 0,
            attackAnim: 0,
            hitFlash,
            spawnProgress: 1,
            deathProgress: 0,
            hpRatio: health / type.health,
          });
          return;
        }

        // Airborne: maintain horizontal jump velocity toward landing target
        velocity.x = jumpVx;
        velocity.z = jumpVz;
        velocity.y -= GRAVITY * dt;

        const res = moveAndCollide(position, velocity, dt, {
          radius: ENEMY_RADIUS,
          height: ENEMY_HEIGHT,
          colliders: arena.colliders,
          arenaHalfSize: arena.arenaHalfSize,
        });
        grounded = res.grounded;
        model.root.position.copy(position);

        if (grounded && velocity.y <= 0) {
          state = ENEMY_STATES.LANDING;
          stateTimer = 0;
        }

        model.updateAnimation(dt, {
          state,
          speed: type.speed,
          attackAnim,
          hitFlash,
          spawnProgress: 1,
          deathProgress: 0,
          hpRatio: health / type.health,
        });
        return;
      }

      // Vector toward player
      const toPlayerX = playerPos.x - position.x;
      const toPlayerZ = playerPos.z - position.z;
      const distXZ = Math.hypot(toPlayerX, toPlayerZ);
      const distY = Math.abs(playerPos.y - position.y);

      // Face player smoothly
      if (distXZ > 0.001) {
        const targetYaw = Math.atan2(toPlayerX, toPlayerZ);
        yaw = lerpAngle(yaw, targetYaw, dt * TURN_SPEED);
        model.root.rotation.y = yaw;
      }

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

      // Shooter LOS re-evaluation every ~0.5s (targets player's current eye/chest height)
      const playerTargetY =
        playerPos.y + (player.getEyeHeight ? player.getEyeHeight() * 0.8 : 1.25);
      if (type.behavior === 'ranged') {
        losTimer -= dt;
        if (losTimer <= 0) {
          losTimer = 0.5;
          _rayOrigin.set(position.x, position.y + 1.4, position.z);
          _rayDir.set(
            playerPos.x - position.x,
            playerTargetY - (position.y + 1.4),
            playerPos.z - position.z
          );
          const losDist = _rayDir.length();
          if (losDist > 0.01) {
            _rayDir.multiplyScalar(1 / losDist);
            _losRaycaster.set(_rayOrigin, _rayDir);
            _losRaycaster.far = losDist;
            hasLOS = _losRaycaster.intersectObjects(arena.meshes, false).length === 0;
          } else {
            hasLOS = true;
          }
        }
      }

      // Determine combat vs navigation movement
      let moveWeight = 1.0;
      let useFlowField = true;
      _desiredDir.set(0, 0, 0);

      if (type.behavior === 'melee') {
        if (distXZ <= type.attackRange && distY <= MELEE_VERTICAL_TOLERANCE) {
          state = ENEMY_STATES.ATTACKING;
          moveWeight = 0.1;
          useFlowField = false;
          if (attackCooldown <= 0) {
            attackCooldown = type.attackCooldown;
            attackAnim = 1.0;
            player.takeDamage(type.damage, position);
            if (onAttack) onAttack(position, type.id);
          }
        } else {
          state = grounded ? ENEMY_STATES.CHASING : ENEMY_STATES.FALLING;
        }
      } else {
        // Ranged (Shooter): hold/strafe & shoot when in range with LOS; otherwise follow flow field
        const preferred = type.preferredRange || 14;
        if (hasLOS && distXZ <= type.attackRange) {
          if (attackCooldown <= 0) {
            state = ENEMY_STATES.ATTACKING;
            attackCooldown = type.attackCooldown;
            attackAnim = 1.0;
            _rayOrigin.set(position.x, position.y + 1.4, position.z);
            _rayDir
              .set(
                playerPos.x - position.x,
                playerTargetY - (position.y + 1.4),
                playerPos.z - position.z
              )
              .normalize();
            onSpawnProjectile(_rayOrigin, _rayDir, type);
            if (onAttack) onAttack(position, type.id);
          } else {
            state = ENEMY_STATES.CHASING;
          }

          if (distXZ < preferred * 0.6) {
            useFlowField = false;
            _desiredDir.set(-toPlayerX, 0, -toPlayerZ).normalize();
            moveWeight = 0.65;
          } else if (distXZ <= preferred * 1.2) {
            useFlowField = false;
            _desiredDir.set(-toPlayerZ * strafeSign, 0, toPlayerX * strafeSign).normalize();
            moveWeight = 0.55;
          }
        } else {
          state = grounded ? ENEMY_STATES.CHASING : ENEMY_STATES.FALLING;
        }
      }

      // Navigation steering (Direct LOS at same height OR Flow Field + Path Smoothing)
      if (useFlowField) {
        let directSteer = false;
        if (distY < 0.7 && distXZ < 18) {
          _rayOrigin.set(position.x, position.y + 1.2, position.z);
          _rayDir.set(toPlayerX, playerPos.y + 1.2 - (position.y + 1.2), toPlayerZ);
          const d = _rayDir.length();
          if (d > 0.01) {
            _rayDir.multiplyScalar(1 / d);
            _losRaycaster.set(_rayOrigin, _rayDir);
            _losRaycaster.far = d;
            if (
              _losRaycaster.intersectObjects(arena.meshes, false).length === 0 &&
              hasClearGroundLine(position.x, position.z, playerPos.x, playerPos.z, position.y, arena.colliders)
            ) {
              directSteer = true;
            }
          }
        }

        if (directSteer && distXZ > 0.001) {
          _desiredDir.set(toPlayerX / distXZ, 0, toPlayerZ / distXZ);
          nextTargetPos.copy(playerPos);
        } else if (navGrid && flowField) {
          const curNode = navGrid.getNearestNode(position);
          let nextNode = flowField.getNextNode(curNode);
          const edgeType = flowField.getNextEdgeType(curNode);

          if (nextNode === -1) {
            // Unreachable (e.g. Boss when player is on a crate with no ramp): wait near base
            if (distXZ > 3.2) {
              _desiredDir.set(toPlayerX / distXZ, 0, toPlayerZ / distXZ);
            } else {
              moveWeight = 0;
            }
            nextTargetPos.copy(position);
          } else if (
            edgeType === EDGE_JUMP_UP &&
            grounded &&
            type.maxJumpHeight > 0 &&
            navGrid.nodeY[nextNode] - position.y <= type.maxJumpHeight
          ) {
            // Initiate ballistic jump to target node
            jumpTargetX = navGrid.nodeX[nextNode];
            jumpTargetY = navGrid.nodeY[nextNode];
            jumpTargetZ = navGrid.nodeZ[nextNode];
            nextTargetPos.set(jumpTargetX, jumpTargetY, jumpTargetZ);

            const distToTarget = Math.hypot(jumpTargetX - position.x, jumpTargetZ - position.z);
            if (distToTarget <= 2.4) {
              state = ENEMY_STATES.JUMPING;
              jumpAnticipating = true;
              jumpTimer = 0;
              return;
            }
            _desiredDir.set(jumpTargetX - position.x, 0, jumpTargetZ - position.z).normalize();
          } else {
            // Path smoothing: skip 1-2 walk nodes ahead if clear at same height
            if (edgeType === EDGE_WALK) {
              const next2 = flowField.getNextNode(nextNode);
              if (
                next2 !== -1 &&
                next2 !== nextNode &&
                flowField.getNextEdgeType(nextNode) === EDGE_WALK &&
                Math.abs(navGrid.nodeY[next2] - position.y) < 0.5 &&
                hasClearGroundLine(
                  position.x,
                  position.z,
                  navGrid.nodeX[next2],
                  navGrid.nodeZ[next2],
                  position.y,
                  arena.colliders
                )
              ) {
                nextNode = next2;
              }
            }

            const tx = navGrid.nodeX[nextNode];
            const ty = navGrid.nodeY[nextNode];
            const tz = navGrid.nodeZ[nextNode];
            nextTargetPos.set(tx, ty, tz);

            const dx = tx - position.x;
            const dz = tz - position.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.05) {
              _desiredDir.set(dx / d, 0, dz / d);
            } else if (edgeType === EDGE_DROP_DOWN && distXZ > 0.05) {
              _desiredDir.set(toPlayerX / distXZ, 0, toPlayerZ / distXZ);
            }
          }
        }
      }

      // Apply sidestep if briefly stuck
      if (sidestepTimer > 0) {
        sidestepTimer -= dt;
        const sx = -_desiredDir.z * sidestepSign;
        const sz = _desiredDir.x * sidestepSign;
        _desiredDir.set(sx, 0, sz);
      }

      const moveX = _desiredDir.x * moveWeight + _sepDir.x * 1.4;
      const moveZ = _desiredDir.z * moveWeight + _sepDir.z * 1.4;
      const moveLen = Math.hypot(moveX, moveZ);

      if (moveLen > 0.001 && moveWeight > 0) {
        velocity.x = (moveX / moveLen) * type.speed * moveWeight + knockbackVel.x;
        velocity.z = (moveZ / moveLen) * type.speed * moveWeight + knockbackVel.z;
      } else {
        velocity.x = knockbackVel.x;
        velocity.z = knockbackVel.z;
      }

      velocity.y -= GRAVITY * dt;

      const wasGrounded = grounded;
      const res = moveAndCollide(position, velocity, dt, {
        radius: ENEMY_RADIUS,
        height: ENEMY_HEIGHT,
        colliders: arena.colliders,
        arenaHalfSize: arena.arenaHalfSize,
      });
      grounded = res.grounded;

      if (!wasGrounded && grounded) {
        state = ENEMY_STATES.LANDING;
        stateTimer = 0;
      } else if (!grounded && velocity.y < -0.5) {
        state = ENEMY_STATES.FALLING;
      }

      // Stuck detection (1s sidestep + 4s teleport fallback)
      if (moveWeight > 0.3 && grounded) {
        stuckTimer += dt;
        totalStuckTimer += dt;
        if (stuckTimer >= 1.0) {
          const moved = Math.hypot(position.x - lastCheckX, position.z - lastCheckZ);
          if (moved < 0.3) {
            sidestepTimer = 0.6;
            sidestepSign = -sidestepSign;
          } else {
            totalStuckTimer = 0;
          }
          stuckTimer = 0;
          lastCheckX = position.x;
          lastCheckZ = position.z;

          if (totalStuckTimer >= 4.0 && navGrid && flowField) {
            const nearest = navGrid.getNearestNode(position);
            const next = flowField.getNextNode(nearest);
            if (next !== -1) {
              position.set(navGrid.nodeX[next], navGrid.nodeY[next], navGrid.nodeZ[next]);
              velocity.set(0, 0, 0);
              if (debugMode) {
                console.warn(`[Nav] Enemy ${id} (${type.id}) stuck >4s; teleported to node ${next}`);
              }
            }
            totalStuckTimer = 0;
          }
        }
      } else {
        stuckTimer = 0;
        totalStuckTimer = 0;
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
