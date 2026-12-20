import * as THREE from 'three';
import { ENEMY_TYPES, getEnemyTypeById } from './enemyTypes.js';
import { createEnemyGeometryCache, createEnemyModel } from './enemyModel.js';
import { createEnemy } from './enemy.js';
import { EDGE_BIT_DROP_DOWN, EDGE_BIT_JUMP_UP, EDGE_BIT_WALK } from '../navigation/navGrid.js';
import { createFlowField } from '../navigation/flowField.js';

const PROJECTILE_POOL_SIZE = 24;
const PROJECTILE_RADIUS = 0.18;
const PROJECTILE_MAX_LIFE = 4.0;

const BLOOD_POOL_SIZE = 28;
const BLOOD_PARTICLES_PER_PUFF = 5;
const BLOOD_DURATION = 0.45;

const MIN_SPAWN_DIST_FROM_PLAYER = 14;

/**
 * Check if a candidate spawn (x, z) is clear of all arena obstacle colliders.
 */
function isSpawnPointClear(x, z, colliders) {
  const pad = 0.9;
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') continue;
    if (col.maxY <= 0.1) continue;
    if (
      x + pad > col.minX &&
      x - pad < col.maxX &&
      z + pad > col.minZ &&
      z - pad < col.maxZ
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Enemy Manager
 *
 * Owns active enemies, pooled Shooter projectiles, pooled blood particle
 * bursts, safe edge spawning, and spawn/kill events for Step 5.
 */
export function createEnemyManager({ scene, arena, player, navGrid }) {
  const geoCache = createEnemyGeometryCache();
  const standardFlowField = navGrid
    ? createFlowField(navGrid, EDGE_BIT_WALK | EDGE_BIT_JUMP_UP | EDGE_BIT_DROP_DOWN)
    : null;
  const bossFlowField = navGrid
    ? createFlowField(navGrid, EDGE_BIT_WALK | EDGE_BIT_DROP_DOWN)
    : null;

  const enemies = [];
  const enemyById = new Map();
  let cachedHitboxMeshes = [];
  let hitboxesDirty = false;
  let nextEnemyId = 1;

  const listeners = {
    enemySpawned: new Set(),
    enemyKilled: new Set(),
    enemyAttack: new Set(),
    projectileImpact: new Set(),
  };

  function emit(event, payload) {
    const set = listeners[event];
    if (!set) return;
    for (const fn of set) fn(payload);
  }

  // =========================================================================
  // Pooled Shooter Projectiles
  // =========================================================================
  const projGeo = new THREE.SphereGeometry(PROJECTILE_RADIUS, 10, 10);
  const projMat = new THREE.MeshBasicMaterial({ color: '#c084fc' });
  const projectilePool = [];

  for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
    const mesh = new THREE.Mesh(projGeo, projMat);
    mesh.visible = false;
    scene.add(mesh);
    projectilePool.push({
      mesh,
      vel: new THREE.Vector3(),
      damage: 12,
      age: 0,
      active: false,
    });
  }
  let projCursor = 0;

  function spawnProjectile(origin, dir, type) {
    const slot = projectilePool[projCursor];
    projCursor = (projCursor + 1) % PROJECTILE_POOL_SIZE;

    slot.mesh.position.copy(origin);
    slot.vel.copy(dir).multiplyScalar(type.projectileSpeed || 18);
    slot.damage = type.damage;
    slot.age = 0;
    slot.active = true;
    slot.mesh.visible = true;
  }

  // =========================================================================
  // Pooled Blood-Like Particle Bursts (on enemy hit)
  // =========================================================================
  const bloodGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  const bloodPool = [];
  for (let i = 0; i < BLOOD_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0,
    });
    const mesh = new THREE.Mesh(bloodGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    bloodPool.push({
      mesh,
      mat,
      vel: new THREE.Vector3(),
      age: 0,
      active: false,
    });
  }
  let bloodCursor = 0;

  function spawnBloodBurst(point, color) {
    for (let i = 0; i < BLOOD_PARTICLES_PER_PUFF; i++) {
      const slot = bloodPool[bloodCursor];
      bloodCursor = (bloodCursor + 1) % BLOOD_POOL_SIZE;

      slot.mesh.position.copy(point);
      slot.vel.set(
        (Math.random() - 0.5) * 4.5,
        Math.random() * 3.2 + 0.8,
        (Math.random() - 0.5) * 4.5
      );
      slot.mat.color.set(color);
      slot.mat.opacity = 0.95;
      slot.age = 0;
      slot.active = true;
      slot.mesh.visible = true;
    }
  }

  function pickWeightedSpawnPoint(spawns) {
    let totalWeight = 0;
    for (let i = 0; i < spawns.length; i++) {
      totalWeight += spawns[i].weight || 1;
    }
    let r = Math.random() * totalWeight;
    for (let i = 0; i < spawns.length; i++) {
      r -= spawns[i].weight || 1;
      if (r <= 0) return spawns[i];
    }
    return spawns[spawns.length - 1];
  }

  function pickSafeEdgeSpawn() {
    const half = arena.arenaHalfSize - 2.5;
    const playerPos = player.getPosition();

    // Prefer layout-defined enemy spawn points when available
    const layoutSpawns = arena.enemySpawns;
    if (Array.isArray(layoutSpawns) && layoutSpawns.length > 0) {
      for (let attempt = 0; attempt < Math.min(20, layoutSpawns.length * 3); attempt++) {
        const sp = pickWeightedSpawnPoint(layoutSpawns);
        const x = sp.position[0];
        const y = sp.position[1] || 0;
        const z = sp.position[2];
        const dx = x - playerPos.x;
        const dz = z - playerPos.z;
        if (dx * dx + dz * dz < MIN_SPAWN_DIST_FROM_PLAYER * MIN_SPAWN_DIST_FROM_PLAYER) continue;
        if (!isSpawnPointClear(x, z, arena.colliders)) continue;

        const cand = new THREE.Vector3(x, y, z);
        if (navGrid) {
          const nodeIdx = navGrid.getNodeAt(cand);
          if (nodeIdx === -1) continue;
          if (
            standardFlowField &&
            standardFlowField.getGoalNode() !== -1 &&
            standardFlowField.getCost(nodeIdx) === Infinity
          ) {
            continue;
          }
          cand.set(navGrid.nodeX[nodeIdx], navGrid.nodeY[nodeIdx], navGrid.nodeZ[nodeIdx]);
        }
        return cand;
      }
    }

    for (let attempt = 0; attempt < 30; attempt++) {
      const edge = Math.floor(Math.random() * 4);
      let x = 0;
      let z = 0;
      const along = (Math.random() * 2 - 1) * half;

      if (edge === 0) {
        x = along;
        z = -half;
      } else if (edge === 1) {
        x = along;
        z = half;
      } else if (edge === 2) {
        x = -half;
        z = along;
      } else {
        x = half;
        z = along;
      }

      const distSq =
        (x - playerPos.x) * (x - playerPos.x) +
        (z - playerPos.z) * (z - playerPos.z);

      if (
        distSq >= MIN_SPAWN_DIST_FROM_PLAYER * MIN_SPAWN_DIST_FROM_PLAYER &&
        isSpawnPointClear(x, z, arena.colliders)
      ) {
        const cand = new THREE.Vector3(x, 0, z);
        if (navGrid) {
          const nodeIdx = navGrid.getNodeAt(cand);
          if (nodeIdx === -1) continue;
          if (
            standardFlowField &&
            standardFlowField.getGoalNode() !== -1 &&
            standardFlowField.getCost(nodeIdx) === Infinity
          ) {
            continue;
          }
          cand.set(navGrid.nodeX[nodeIdx], navGrid.nodeY[nodeIdx], navGrid.nodeZ[nodeIdx]);
        }
        return cand;
      }
    }

    // Fallback safe corner
    return new THREE.Vector3(half - 1, 0, -half + 1);
  }

  function spawn(typeId, position, { healthMult = 1, speedMult = 1 } = {}) {
    const baseType = getEnemyTypeById(typeId) || ENEMY_TYPES[0];
    const type =
      healthMult === 1 && speedMult === 1
        ? baseType
        : {
            ...baseType,
            health: Math.round(baseType.health * healthMult),
            speed: baseType.speed * speedMult,
          };
    const spawnPos = position ? position.clone() : pickSafeEdgeSpawn();
    const id = nextEnemyId++;

    const model = createEnemyModel({
      enemyId: id,
      type,
      geoCache: geoCache.cache,
    });
    scene.add(model.root);

    const enemy = createEnemy({ id, type, model, spawnPos });
    enemies.push(enemy);
    enemyById.set(id, enemy);
    hitboxesDirty = true;

    emit('enemySpawned', enemy);
    return enemy;
  }

  function spawnRandom() {
    const type = ENEMY_TYPES[Math.floor(Math.random() * ENEMY_TYPES.length)];
    return spawn(type.id);
  }

  function spawnGroup(count = 5) {
    for (let i = 0; i < count; i++) {
      spawnRandom();
    }
  }

  function removeEnemyAt(index) {
    const enemy = enemies[index];
    scene.remove(enemy.model.root);
    enemy.model.dispose();
    enemyById.delete(enemy.id);
    enemies.splice(index, 1);
    hitboxesDirty = true;
  }

  function updateProjectiles(dt) {
    const playerPos = player.getPosition();
    const half = arena.arenaHalfSize;

    for (let i = 0; i < projectilePool.length; i++) {
      const p = projectilePool[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= PROJECTILE_MAX_LIFE) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      p.mesh.position.addScaledVector(p.vel, dt);
      const pos = p.mesh.position;

      // Arena bounds or floor
      if (
        pos.y <= 0.1 ||
        Math.abs(pos.x) >= half ||
        Math.abs(pos.z) >= half
      ) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Wall/crate AABB collision
      let hitWall = false;
      for (let c = 0; c < arena.colliders.length; c++) {
        const col = arena.colliders[c];
        if (col.type === 'ramp') continue;
        if (
          pos.x + PROJECTILE_RADIUS > col.minX &&
          pos.x - PROJECTILE_RADIUS < col.maxX &&
          pos.y + PROJECTILE_RADIUS > col.minY &&
          pos.y - PROJECTILE_RADIUS < col.maxY &&
          pos.z + PROJECTILE_RADIUS > col.minZ &&
          pos.z - PROJECTILE_RADIUS < col.maxZ
        ) {
          hitWall = true;
          break;
        }
      }
      if (hitWall) {
        emit('projectileImpact', pos.clone());
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Player hit check (follows player's current crouch/stand collider height)
      const dx = pos.x - playerPos.x;
      const dz = pos.z - playerPos.z;
      const playerH = player.getColliderHeight ? player.getColliderHeight() : 1.85;
      if (
        dx * dx + dz * dz <= 0.55 * 0.55 &&
        pos.y >= playerPos.y &&
        pos.y <= playerPos.y + playerH
      ) {
        player.takeDamage(p.damage, pos);
        p.active = false;
        p.mesh.visible = false;
      }
    }
  }

  function updateBloodPool(dt) {
    for (let i = 0; i < bloodPool.length; i++) {
      const b = bloodPool[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= BLOOD_DURATION) {
        b.active = false;
        b.mesh.visible = false;
      } else {
        b.vel.y -= 12 * dt;
        b.mesh.position.addScaledVector(b.vel, dt);
        b.mat.opacity = 0.95 * (1 - b.age / BLOOD_DURATION);
      }
    }
  }

  return {
    spawn,
    spawnRandom,
    spawnGroup,

    getEnemies: () => enemies,

    getActiveCount() {
      let count = 0;
      for (let i = 0; i < enemies.length; i++) {
        if (enemies[i].isAlive()) count++;
      }
      return count;
    },

    /**
     * Return cached array of alive enemy hitbox meshes for raycasting.
     */
    getHitboxMeshes() {
      if (hitboxesDirty) {
        cachedHitboxMeshes = [];
        for (let i = 0; i < enemies.length; i++) {
          if (enemies[i].isAlive()) {
            cachedHitboxMeshes.push(...enemies[i].model.hitboxMeshes);
          }
        }
        hitboxesDirty = false;
      }
      return cachedHitboxMeshes;
    },

    /**
     * Apply weapon hitscan damage to a struck enemy hitbox.
     */
    handleWeaponHit(hit, baseDamage, shotDir, weapon = null) {
      const { enemyId, hitZone } = hit.object.userData || {};
      const enemy = enemyById.get(enemyId);
      if (!enemy || !enemy.isAlive()) return null;

      const isHeadshot = hitZone === 'head';
      const finalDamage = isHeadshot ? baseDamage * 2 : baseDamage;
      const killed = enemy.applyDamage(finalDamage, shotDir);

      spawnBloodBurst(hit.point, enemy.type.color);

      if (killed) {
        enemy.lastHitHeadshot = isHeadshot;
        enemy.lastHitWeaponName = weapon ? weapon.name : 'Unknown';
        enemy.lastHitIsMelee = Boolean(weapon && weapon.type === 'melee');
        hitboxesDirty = true;
        emit('enemyKilled', enemy);
      }

      return {
        enemy,
        damage: finalDamage,
        isHeadshot,
        killed,
      };
    },

    update(dt, { debugMode = false } = {}) {
      const playerPos = player.getPosition();
      if (standardFlowField) standardFlowField.update(dt, playerPos);
      if (bossFlowField) bossFlowField.update(dt, playerPos);

      for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];
        const field = enemy.type.maxJumpHeight > 0 ? standardFlowField : bossFlowField;
        enemy.update(dt, {
          player,
          arena,
          enemies,
          navGrid,
          flowField: field,
          debugMode,
          onSpawnProjectile: spawnProjectile,
          onAttack: (pos, typeId) => emit('enemyAttack', { position: pos.clone(), typeId }),
        });
        if (enemy.isFinished()) {
          removeEnemyAt(i);
        }
      }

      updateProjectiles(dt);
      updateBloodPool(dt);
    },

    getJumpingCount() {
      let count = 0;
      for (let i = 0; i < enemies.length; i++) {
        if (enemies[i].isJumping()) count++;
      }
      return count;
    },

    getFlowFieldComputeMs: () =>
      standardFlowField ? standardFlowField.getLastComputeMs() : 0,

    killAll() {
      for (let i = enemies.length - 1; i >= 0; i--) {
        removeEnemyAt(i);
      }
    },

    on(event, handler) {
      if (!listeners[event]) return () => {};
      listeners[event].add(handler);
      return () => listeners[event].delete(handler);
    },

    dispose() {
      for (let i = enemies.length - 1; i >= 0; i--) {
        removeEnemyAt(i);
      }
      for (const p of projectilePool) {
        scene.remove(p.mesh);
      }
      projGeo.dispose();
      projMat.dispose();

      for (const b of bloodPool) {
        scene.remove(b.mesh);
        b.mat.dispose();
      }
      bloodGeo.dispose();

      geoCache.dispose();
      listeners.enemySpawned.clear();
      listeners.enemyKilled.clear();
    },
  };
}
