import * as THREE from 'three';
import { settingsStore } from './settings/settingsStore.js';

// Reserve ammo constant (kept explicit so future steps can switch to finite ammo)
export const RESERVE_AMMO = Infinity;
export const REFILL_ALL_GUNS_ON_PICKUP = true;
export const SPRINT_SPREAD_MULTIPLIER = 1.4; // Set to 1.0 for no sprint accuracy penalty
export const CROUCH_SPREAD_MULTIPLIER = 0.6;
export const CROUCH_RECOIL_MULTIPLIER = 0.8;
const MIN_SPREAD = 0.0005;
const MAX_SPREAD = 0.25;
const SPRINT_FIRE_HOLD_TIME = 0.3; // Seconds after last shot before returning to full sprint pose

const DEFAULT_ADS_FOV = 55;
const SNIPER_ADS_FOV = 22;

const HOLSTER_DURATION = 0.15;
const GLOBAL_SWITCH_COOLDOWN = 0.08;

// Knife melee constants
const KNIFE_HIT_FRAME = 0.42; // normalized swing progress when hit check executes
const KNIFE_MAX_TARGETS_PER_SWING = 2;
const KNIFE_BACKSTAB_MULTIPLIER = 2;
const KNIFE_HEAVY_DAMAGE = 90;
const KNIFE_HEAVY_RATE = 0.85;
const KNIFE_HEAVY_RANGE = 2.6;

const TRACER_POOL_SIZE = 16;
const TRACER_DURATION = 0.09;

const IMPACT_POOL_SIZE = 32;
const IMPACT_DURATION = 2.0;

const SHELL_POOL_SIZE = 16;
const SHELL_DURATION = 1.4;

const MUZZLE_FLASH_DURATION = 0.045;

// Per-weapon camera recoil & shake tuning (radians)
const RECOIL_TUNING = {
  pistol: { pitch: 0.022, yaw: 0.008, bloom: 0.012, shake: 0.008, fovPunch: 0.6 },
  'assault-rifle': { pitch: 0.018, yaw: 0.009, bloom: 0.008, shake: 0.007, fovPunch: 0.5 },
  shotgun: { pitch: 0.065, yaw: 0.02, bloom: 0.02, shake: 0.026, fovPunch: 2.8 },
  'sniper-rifle': { pitch: 0.095, yaw: 0.015, bloom: 0.03, shake: 0.032, fovPunch: 3.5 },
};

function createEmitter() {
  const listeners = new Map();
  return {
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
      return () => listeners.get(event)?.delete(handler);
    },
    emit(event, payload) {
      const set = listeners.get(event);
      if (!set) return;
      for (const handler of set) handler(payload);
    },
    clear() {
      listeners.clear();
    },
  };
}

/**
 * Multi-Slot Weapon & Melee System
 *
 * Manages 3 loadout slots (Primary, Pistol, Knife) with independent magazine
 * ammo and fire-rate cooldowns, holster/draw switching, gun hitscan, and
 * knife hit-frame slash/stab combat.
 */
export function createWeaponSystem({ loadout, scene, camera, player, viewmodel, arena, enemyManager }) {
  const emitter = createEmitter();
  const raycaster = new THREE.Raycaster();

  // Per-slot persistent state
  const slots = loadout.map((w) => ({
    weapon: w,
    ammo: w.type === 'gun' ? w.magazineSize : Infinity,
    nextReadyTime: 0,
    reloading: false,
    reloadElapsed: 0,
  }));

  let activeIndex = 0; // Start on Slot 1 (Primary)
  let elapsedGameTime = 0;

  // Switching state machine
  let switchPhase = 'DRAW'; // 'IDLE' | 'HOLSTER' | 'DRAW'
  let switchTimer = 0;
  let switchDuration = slots[0].weapon.drawTime || 0.35;
  let pendingSlotIndex = -1;
  let queuedSlotIndex = -1;
  let globalSwitchCooldown = 0;

  // Gun spread & ADS state
  let recoilBloom = 0;
  let currentSpread = slots[0].weapon.spread || 0;
  let adsActive = false;
  let scopedActive = false;
  let fovPunch = 0;
  let fireStateLabel = 'READY';
  let sprintFirePoseTimer = 0;
  let activeSpreadMultiplier = 1.0;

  // Knife swing state
  let knifeSwinging = false;
  let knifeSwingElapsed = 0;
  let knifeSwingDuration = 0.35;
  let knifeHitChecked = false;
  let knifeIsHeavy = false;
  let knifeAltSlash = false;

  // Reusable math temporaries
  const shootOrigin = new THREE.Vector3();
  const shootDir = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const lookTarget = new THREE.Vector3();
  const _enemyFwd = new THREE.Vector3();

  // =========================================================================
  // Pooled Visual Feedback (Tracers, Impact Marks, Muzzle Flash, Shells)
  // =========================================================================
  const tracerPool = [];
  for (let i = 0; i < TRACER_POOL_SIZE; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.visible = false;
    line.frustumCulled = false;
    scene.add(line);
    tracerPool.push({ line, geo, mat, age: 0, active: false });
  }
  let tracerCursor = 0;

  const impactGeo = new THREE.PlaneGeometry(0.14, 0.14);
  const impactPool = [];
  for (let i = 0; i < IMPACT_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(impactGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    impactPool.push({ mesh, mat, age: 0, active: false });
  }
  let impactCursor = 0;

  const muzzleGeo = new THREE.SphereGeometry(0.06, 8, 8);
  const muzzleMat = new THREE.MeshBasicMaterial({
    color: '#fef08a',
    transparent: true,
    opacity: 0,
  });
  const muzzleMesh = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzleMesh.visible = false;
  scene.add(muzzleMesh);

  const muzzleLight = new THREE.PointLight('#ffffff', 0, 7, 2);
  scene.add(muzzleLight);
  let muzzleFlashTimer = 0;

  const shellGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.048, 6);
  const shellPool = [];
  for (let i = 0; i < SHELL_POOL_SIZE; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.35,
      metalness: 0.8,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(shellGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    shellPool.push({
      mesh,
      mat,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      age: 0,
      bounced: false,
      active: false,
    });
  }
  let shellCursor = 0;

  function spawnShellCasing(weapon) {
    const slot = shellPool[shellCursor];
    shellCursor = (shellCursor + 1) % SHELL_POOL_SIZE;

    const ejectOrigin = viewmodel.getEjectWorldPosition(camera);
    slot.mesh.position.copy(ejectOrigin);
    slot.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    slot.mat.color.set(weapon.id === 'shotgun' ? '#dc2626' : '#eab308');

    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    slot.vel
      .copy(camRight)
      .multiplyScalar(2.2 + Math.random() * 1.1)
      .addScaledVector(camUp, 1.6 + Math.random() * 0.8);

    slot.rotVel.set(
      (Math.random() - 0.5) * 18,
      (Math.random() - 0.5) * 18,
      (Math.random() - 0.5) * 18
    );
    slot.mat.opacity = 1;
    slot.age = 0;
    slot.bounced = false;
    slot.active = true;
    slot.mesh.visible = true;
  }

  function spawnTracer(start, end, color) {
    const slot = tracerPool[tracerCursor];
    tracerCursor = (tracerCursor + 1) % TRACER_POOL_SIZE;

    const attr = slot.geo.getAttribute('position');
    attr.setXYZ(0, start.x, start.y, start.z);
    attr.setXYZ(1, end.x, end.y, end.z);
    attr.needsUpdate = true;

    slot.mat.color.set(color);
    slot.mat.opacity = 0.85;
    slot.age = 0;
    slot.active = true;
    slot.line.visible = true;
  }

  function spawnImpact(point, normal, color) {
    const slot = impactPool[impactCursor];
    impactCursor = (impactCursor + 1) % IMPACT_POOL_SIZE;

    slot.mesh.position.copy(point).addScaledVector(normal, 0.012);
    lookTarget.copy(slot.mesh.position).add(normal);
    slot.mesh.lookAt(lookTarget);
    slot.mat.color.set(color);
    slot.mat.opacity = 0.9;
    slot.age = 0;
    slot.active = true;
    slot.mesh.visible = true;
  }

  function triggerMuzzleFlash(muzzlePos, color) {
    if (scopedActive) return;
    muzzleMesh.position.copy(muzzlePos);
    muzzleMesh.rotation.z = Math.random() * Math.PI * 2;
    muzzleMesh.scale.setScalar(0.85 + Math.random() * 0.65);
    muzzleMesh.visible = true;
    muzzleMat.opacity = 0.95;
    muzzleLight.color.set(color);
    muzzleLight.position.copy(muzzlePos);
    muzzleLight.intensity = 6;
    muzzleFlashTimer = MUZZLE_FLASH_DURATION;
  }

  function updatePools(dt) {
    for (const slot of tracerPool) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= TRACER_DURATION) {
        slot.active = false;
        slot.line.visible = false;
      } else {
        slot.mat.opacity = 0.85 * (1 - slot.age / TRACER_DURATION);
      }
    }

    for (const slot of impactPool) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= IMPACT_DURATION) {
        slot.active = false;
        slot.mesh.visible = false;
      } else {
        slot.mat.opacity = 0.9 * (1 - slot.age / IMPACT_DURATION);
      }
    }

    if (muzzleFlashTimer > 0) {
      muzzleFlashTimer -= dt;
      if (muzzleFlashTimer <= 0) {
        muzzleMesh.visible = false;
        muzzleLight.intensity = 0;
      }
    }

    for (const slot of shellPool) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= SHELL_DURATION) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      slot.vel.y -= 14 * dt;
      slot.mesh.position.addScaledVector(slot.vel, dt);
      slot.mesh.rotation.x += slot.rotVel.x * dt;
      slot.mesh.rotation.y += slot.rotVel.y * dt;
      slot.mesh.rotation.z += slot.rotVel.z * dt;

      if (slot.mesh.position.y <= 0.03) {
        slot.mesh.position.y = 0.03;
        if (!slot.bounced) {
          slot.vel.y = Math.abs(slot.vel.y) * 0.35;
          slot.vel.x *= 0.55;
          slot.vel.z *= 0.55;
          slot.bounced = true;
        } else {
          slot.vel.set(0, 0, 0);
          slot.rotVel.set(0, 0, 0);
        }
      }

      if (slot.age > SHELL_DURATION - 0.35) {
        slot.mat.opacity = Math.max(0, (SHELL_DURATION - slot.age) / 0.35);
      }
    }
  }

  // =========================================================================
  // Switching & Reload Helpers
  // =========================================================================
  function cancelReload() {
    const slot = slots[activeIndex];
    if (!slot.reloading) return;
    slot.reloading = false;
    slot.reloadElapsed = 0;
    emitter.emit('reload', { phase: 'cancel', weapon: slot.weapon });
  }

  function startReload() {
    const slot = slots[activeIndex];
    if (slot.weapon.type !== 'gun') return;
    if (slot.reloading || slot.ammo >= slot.weapon.magazineSize) return;
    slot.reloading = true;
    slot.reloadElapsed = 0;
    adsActive = false;
    scopedActive = false;
    emitter.emit('reload', { phase: 'start', weapon: slot.weapon });
  }

  function requestSwitchTo(targetIdx) {
    if (targetIdx < 0 || targetIdx >= slots.length) return;
    if (switchPhase === 'IDLE' && targetIdx === activeIndex) return;
    if (switchPhase === 'HOLSTER' && targetIdx === pendingSlotIndex) return;
    if (switchPhase === 'DRAW' && targetIdx === activeIndex && queuedSlotIndex === -1) return;

    if (switchPhase === 'IDLE') {
      // Cancel reload, ADS, scope, and knife swing immediately
      cancelReload();
      adsActive = false;
      scopedActive = false;
      knifeSwinging = false;

      pendingSlotIndex = targetIdx;
      queuedSlotIndex = -1;
      switchPhase = 'HOLSTER';
      switchTimer = 0;
      switchDuration = HOLSTER_DURATION;
      viewmodel.startHolster(HOLSTER_DURATION);
    } else {
      // Queue latest request during active switch
      queuedSlotIndex = targetIdx;
    }
  }

  // =========================================================================
  // Gun & Knife Combat
  // =========================================================================
  function computeGunDamage(weapon, distance) {
    const falloffStart = weapon.range * 0.6;
    if (distance <= falloffStart) return weapon.damage;
    const t = (distance - falloffStart) / (weapon.range - falloffStart);
    const scale = Math.max(0.4, 1 - t * 0.6);
    return Math.round(weapon.damage * scale);
  }

  function fireGun(slot) {
    const weapon = slot.weapon;
    slot.ammo -= 1;
    slot.nextReadyTime = elapsedGameTime + 1 / weapon.fireRate;
    sprintFirePoseTimer = SPRINT_FIRE_HOLD_TIME;

    const tuning = RECOIL_TUNING[weapon.id] || RECOIL_TUNING.pistol;
    const crouchRecoilMult = THREE.MathUtils.lerp(
      1.0,
      CROUCH_RECOIL_MULTIPLIER,
      player.getCrouchAmount ? player.getCrouchAmount() : 0
    );
    const yawKick = (Math.random() - 0.5) * 2 * tuning.yaw * crouchRecoilMult;
    player.addRecoil(tuning.pitch * crouchRecoilMult, yawKick);
    player.addShake(tuning.shake);
    fovPunch = Math.min(5, fovPunch + tuning.fovPunch);
    recoilBloom = Math.min(0.08, recoilBloom + tuning.bloom);

    viewmodel.triggerRecoil(weapon.id === 'sniper-rifle' ? 1.6 : weapon.id === 'shotgun' ? 1.4 : 1.0);
    spawnShellCasing(weapon);

    camera.getWorldDirection(shootDir);
    shootOrigin.copy(camera.position);
    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    const muzzleWorld = viewmodel.getMuzzleWorldPosition(camera);
    triggerMuzzleFlash(muzzleWorld, weapon.color);

    raycaster.far = weapon.range;
    let anyEnemyHitThisShot = false;

    for (let i = 0; i < weapon.pellets; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * currentSpread;
      const offsetX = Math.cos(angle) * radius;
      const offsetY = Math.sin(angle) * radius;

      const pelletDir = shootDir
        .clone()
        .addScaledVector(camRight, offsetX)
        .addScaledVector(camUp, offsetY)
        .normalize();

      raycaster.set(shootOrigin, pelletDir);

      const enemyHits = enemyManager
        ? raycaster.intersectObjects(enemyManager.getHitboxMeshes(), false)
        : [];
      const arenaHits = raycaster.intersectObjects(arena.meshes, false);

      const closestEnemy = enemyHits.length > 0 ? enemyHits[0] : null;
      const closestArena = arenaHits.length > 0 ? arenaHits[0] : null;

      const hitEnemy =
        closestEnemy && (!closestArena || closestEnemy.distance <= closestArena.distance);

      if (hitEnemy) {
        anyEnemyHitThisShot = true;
        const baseDmg = computeGunDamage(weapon, closestEnemy.distance);
        const result = enemyManager.handleWeaponHit(closestEnemy, baseDmg, pelletDir, weapon);

        spawnTracer(muzzleWorld, closestEnemy.point, weapon.color);

        emitter.emit('hit', {
          point: closestEnemy.point.clone(),
          normal: pelletDir.clone().negate(),
          object: closestEnemy.object,
          distance: closestEnemy.distance,
          damage: result ? result.damage : baseDmg,
          weapon,
          isEnemy: true,
          isHeadshot: Boolean(result?.isHeadshot),
          killed: Boolean(result?.killed),
        });
      } else if (closestArena) {
        if (closestArena.face) {
          normalMatrix.getNormalMatrix(closestArena.object.matrixWorld);
          worldNormal.copy(closestArena.face.normal).applyMatrix3(normalMatrix).normalize();
        } else {
          worldNormal.copy(pelletDir).negate();
        }

        const dmg = computeGunDamage(weapon, closestArena.distance);
        spawnTracer(muzzleWorld, closestArena.point, weapon.color);
        spawnImpact(closestArena.point, worldNormal, weapon.color);

        emitter.emit('hit', {
          point: closestArena.point.clone(),
          normal: worldNormal.clone(),
          object: closestArena.object,
          distance: closestArena.distance,
          damage: dmg,
          weapon,
          isEnemy: false,
        });
      } else {
        const endPoint = shootOrigin.clone().addScaledVector(pelletDir, weapon.range);
        spawnTracer(muzzleWorld, endPoint, weapon.color);
      }
    }

    emitter.emit('shoot', {
      weapon,
      ammo: slot.ammo,
      maxAmmo: weapon.magazineSize,
      hitEnemy: anyEnemyHitThisShot,
      muzzleWorld: muzzleWorld.clone(),
      direction: shootDir.clone(),
    });

    if (slot.ammo <= 0) {
      startReload();
    }
  }

  function startKnifeSwing(slot, heavy) {
    const weapon = slot.weapon;
    const rate = heavy ? KNIFE_HEAVY_RATE : weapon.attackRate;
    const duration = heavy ? 0.48 : 0.34;

    slot.nextReadyTime = elapsedGameTime + 1 / rate;
    sprintFirePoseTimer = SPRINT_FIRE_HOLD_TIME;
    knifeSwinging = true;
    knifeSwingElapsed = 0;
    knifeSwingDuration = duration;
    knifeHitChecked = false;
    knifeIsHeavy = heavy;

    let animType = 'stab';
    if (!heavy) {
      knifeAltSlash = !knifeAltSlash;
      animType = knifeAltSlash ? 'slash-ltr' : 'slash-rtl';
    }
    viewmodel.triggerKnifeSwing(animType, duration);
    emitter.emit('meleeSwing', { isHeavy: heavy, weapon });
  }

  function executeKnifeHitCheck(slot) {
    const weapon = slot.weapon;
    const range = knifeIsHeavy ? KNIFE_HEAVY_RANGE : weapon.meleeRange;
    const baseDmg = knifeIsHeavy ? KNIFE_HEAVY_DAMAGE : weapon.damage;
    const halfArcRad = THREE.MathUtils.degToRad((weapon.meleeArc || 60) * 0.5);

    camera.getWorldDirection(shootDir);
    shootOrigin.copy(camera.position);
    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    raycaster.far = range;
    const enemyMeshes = enemyManager ? enemyManager.getHitboxMeshes() : [];

    // Sample a fan of rays within the melee arc (center prioritized first)
    const sampleAngles = [
      [0, 0],
      [halfArcRad * 0.45, 0],
      [-halfArcRad * 0.45, 0],
      [halfArcRad * 0.9, 0],
      [-halfArcRad * 0.9, 0],
      [0, 0.14],
      [0, -0.14],
    ];

    const bestByEnemy = new Map();
    let wallHit = null;

    for (let s = 0; s < sampleAngles.length; s++) {
      const [ax, ay] = sampleAngles[s];
      const dir = shootDir
        .clone()
        .addScaledVector(camRight, Math.tan(ax))
        .addScaledVector(camUp, Math.tan(ay))
        .normalize();

      raycaster.set(shootOrigin, dir);
      const enemyHits = enemyMeshes.length > 0 ? raycaster.intersectObjects(enemyMeshes, false) : [];
      const arenaHits = raycaster.intersectObjects(arena.meshes, false);

      const closestArena = arenaHits.length > 0 ? arenaHits[0] : null;
      if (s === 0 && closestArena) {
        wallHit = closestArena;
      }

      if (enemyHits.length > 0) {
        const hit = enemyHits[0];
        // Respect walls: cannot hit enemies through obstacles
        if (closestArena && closestArena.distance < hit.distance) continue;

        const enemyId = hit.object.userData?.enemyId;
        if (!enemyId) continue;

        if (!bestByEnemy.has(enemyId)) {
          bestByEnemy.set(enemyId, { hit, dir, anglePriority: s });
        }
      }
    }

    if (bestByEnemy.size > 0) {
      // Prioritize closest to crosshair center, then distance
      const targets = Array.from(bestByEnemy.values())
        .sort((a, b) => a.anglePriority - b.anglePriority || a.hit.distance - b.hit.distance)
        .slice(0, KNIFE_MAX_TARGETS_PER_SWING);

      for (const entry of targets) {
        const { hit, dir } = entry;
        let dmg = baseDmg;

        // Check backstab bonus (player facing roughly same direction as enemy)
        const enemyList = enemyManager.getEnemies();
        const enemyObj = enemyList.find((e) => e.id === hit.object.userData?.enemyId);
        let isBackstab = false;
        if (enemyObj) {
          const eYaw = enemyObj.model.root.rotation.y;
          _enemyFwd.set(Math.sin(eYaw), 0, Math.cos(eYaw));
          const dot = shootDir.x * _enemyFwd.x + shootDir.z * _enemyFwd.z;
          if (dot > 0.35) {
            dmg *= KNIFE_BACKSTAB_MULTIPLIER;
            isBackstab = true;
          }
        }

        const result = enemyManager.handleWeaponHit(hit, dmg, dir, weapon);
        emitter.emit('hit', {
          point: hit.point.clone(),
          normal: dir.clone().negate(),
          object: hit.object,
          distance: hit.distance,
          damage: result ? result.damage : dmg,
          weapon,
          isEnemy: true,
          isHeadshot: Boolean(result?.isHeadshot),
          isBackstab,
          killed: Boolean(result?.killed),
        });
      }
      return;
    }

    // No enemy hit: check if center ray struck a wall/crate for clink + sparks
    if (wallHit) {
      if (wallHit.face) {
        normalMatrix.getNormalMatrix(wallHit.object.matrixWorld);
        worldNormal.copy(wallHit.face.normal).applyMatrix3(normalMatrix).normalize();
      } else {
        worldNormal.copy(shootDir).negate();
      }
      emitter.emit('meleeWallHit', {
        point: wallHit.point.clone(),
        normal: worldNormal.clone(),
        weapon,
      });
    }
  }

  return {
    on: emitter.on,
    cancelReload,

    refillMagazine() {
      const active = slots[activeIndex];
      if (REFILL_ALL_GUNS_ON_PICKUP) {
        for (const s of slots) {
          if (s.weapon.type !== 'gun') continue;
          if (s.reloading) {
            s.reloading = false;
            s.reloadElapsed = 0;
          }
          s.ammo = s.weapon.magazineSize;
        }
      } else if (active.weapon.type === 'gun') {
        if (active.reloading) {
          active.reloading = false;
          active.reloadElapsed = 0;
        }
        active.ammo = active.weapon.magazineSize;
      }
    },

    update(dt, input) {
      elapsedGameTime += dt;
      globalSwitchCooldown = Math.max(0, globalSwitchCooldown - dt);
      recoilBloom = Math.max(0, recoilBloom - dt * 0.08);
      fovPunch = Math.max(0, fovPunch - dt * 22);
      sprintFirePoseTimer = Math.max(0, sprintFirePoseTimer - dt);

      // 1. Handle weapon switch requests (Q, E, 1, 2, 3, scroll)
      if (input.consumePrevSlotPressed()) {
        const base = switchPhase === 'HOLSTER' ? pendingSlotIndex : activeIndex;
        requestSwitchTo((base + slots.length - 1) % slots.length);
      } else if (input.consumeNextSlotPressed()) {
        const base = switchPhase === 'HOLSTER' ? pendingSlotIndex : activeIndex;
        requestSwitchTo((base + 1) % slots.length);
      } else {
        const direct = input.consumeDirectSlotPressed();
        if (direct >= 1 && direct <= slots.length) {
          requestSwitchTo(direct - 1);
        }
      }

      // 2. Advance switch state machine
      if (switchPhase === 'HOLSTER') {
        switchTimer += dt;
        if (switchTimer >= switchDuration) {
          const prevSlotNum = activeIndex + 1;
          activeIndex = pendingSlotIndex;
          pendingSlotIndex = -1;

          const newWeapon = slots[activeIndex].weapon;
          viewmodel.setActiveSlot(activeIndex);
          switchPhase = 'DRAW';
          switchTimer = 0;
          switchDuration = newWeapon.drawTime || 0.3;
          viewmodel.startDraw(switchDuration);
          globalSwitchCooldown = GLOBAL_SWITCH_COOLDOWN;

          emitter.emit('weaponSwitch', {
            fromSlot: prevSlotNum,
            toSlot: activeIndex + 1,
            weapon: newWeapon,
          });
        }
      } else if (switchPhase === 'DRAW') {
        switchTimer += dt;
        if (switchTimer >= switchDuration) {
          switchPhase = 'IDLE';
          switchTimer = 0;
          if (queuedSlotIndex !== -1 && queuedSlotIndex !== activeIndex) {
            const nextIdx = queuedSlotIndex;
            queuedSlotIndex = -1;
            requestSwitchTo(nextIdx);
          } else {
            queuedSlotIndex = -1;
          }
        }
      }

      const slot = slots[activeIndex];
      const weapon = slot.weapon;
      const isSwitching = switchPhase !== 'IDLE';
      const isSprinting = player.isSprinting();

      // 3. Reload timer (always drain reload key so pressing R mid-reload never buffers)
      const wantsReload = input.consumeReloadPressed();
      if (!isSwitching && weapon.type === 'gun') {
        if (slot.reloading) {
          slot.reloadElapsed += dt;
          if (slot.reloadElapsed >= weapon.reloadTime) {
            slot.reloading = false;
            slot.reloadElapsed = 0;
            slot.ammo = weapon.magazineSize;
            emitter.emit('reload', { phase: 'complete', weapon });
          }
        } else if (wantsReload) {
          startReload();
        }
      }

      // 4. ADS & Sniper scope (guns only; ADS overrides sprint so ADS wins)
      adsActive =
        weapon.type === 'gun' &&
        input.isAdsHeld() &&
        !isSwitching &&
        !slot.reloading;
      scopedActive = adsActive && weapon.id === 'sniper-rifle';

      const sprintFovBoost = isSprinting ? (weapon.type === 'melee' ? 7 : 5) : 0;
      const baseFov = settingsStore.get().fov + sprintFovBoost;
      const targetFov =
        (adsActive
          ? weapon.id === 'sniper-rifle'
            ? SNIPER_ADS_FOV
            : DEFAULT_ADS_FOV
          : baseFov) + fovPunch;

      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14);
        camera.updateProjectionMatrix();
      }

      // 5. Dynamic spread (guns)
      const vel = player.getVelocity();
      const horizSpeed = Math.hypot(vel.x, vel.z);
      const moveFactor = Math.min(1, horizSpeed / 7.5);

      let targetSpread = weapon.type === 'gun' ? weapon.spread : 0;
      if (adsActive) {
        targetSpread *= weapon.id === 'sniper-rifle' ? 0.05 : 0.3;
      }
      targetSpread += moveFactor * 0.025;
      if (!player.isGrounded()) targetSpread += 0.04;
      targetSpread += recoilBloom;

      const crouchAmt = player.getCrouchAmount ? player.getCrouchAmount() : 0;
      const crouchSpreadMult = THREE.MathUtils.lerp(1.0, CROUCH_SPREAD_MULTIPLIER, crouchAmt);
      const sprintMult = isSprinting && !adsActive ? SPRINT_SPREAD_MULTIPLIER : 1.0;

      activeSpreadMultiplier = sprintMult * crouchSpreadMult;
      targetSpread = THREE.MathUtils.clamp(
        targetSpread * activeSpreadMultiplier,
        MIN_SPREAD,
        MAX_SPREAD
      );

      currentSpread += (targetSpread - currentSpread) * Math.min(1, dt * 14);

      // 6. Knife swing hit-frame timer
      if (knifeSwinging) {
        knifeSwingElapsed += dt;
        const progress = knifeSwingElapsed / knifeSwingDuration;
        if (!knifeHitChecked && progress >= KNIFE_HIT_FRAME) {
          knifeHitChecked = true;
          executeKnifeHitCheck(slot);
        }
        if (progress >= 1) {
          knifeSwinging = false;
        }
      }

      // 7. Firing / Attacking
      const readyByCooldown =
        elapsedGameTime >= slot.nextReadyTime && globalSwitchCooldown <= 0;

      if (isSwitching) {
        fireStateLabel = switchPhase;
        input.consumePrimaryFirePressed();
        input.consumeSecondaryFirePressed();
      } else if (weapon.type === 'melee') {
        const wantsSlash = input.isPrimaryFireHeld();
        const wantsStab = input.consumeSecondaryFirePressed();
        fireStateLabel = knifeSwinging ? (knifeIsHeavy ? 'STAB' : 'SLASH') : 'READY';

        if (!knifeSwinging && readyByCooldown) {
          if (wantsStab) {
            startKnifeSwing(slot, true);
          } else if (wantsSlash) {
            startKnifeSwing(slot, false);
          }
        }
      } else {
        input.consumeSecondaryFirePressed();
        const clickedPrimary = input.consumePrimaryFirePressed();
        const wantsFire = weapon.automatic
          ? input.isPrimaryFireHeld()
          : clickedPrimary;

        if (slot.reloading) {
          fireStateLabel = 'RELOADING';
        } else if (!readyByCooldown) {
          fireStateLabel = 'COOLDOWN';
        } else {
          fireStateLabel = 'READY';
        }

        if (wantsFire && !slot.reloading && readyByCooldown) {
          if (slot.ammo > 0) {
            fireGun(slot);
          } else {
            emitter.emit('dryFire', { weapon });
            startReload();
          }
        }
      }

      updatePools(dt);
    },

    getActiveSlot: () => activeIndex + 1,
    getEquippedWeapon: () => slots[activeIndex].weapon,
    getSlots: () => slots,
    getSwitchState: () => switchPhase,
    getKnifeState: () =>
      slots[activeIndex].weapon.type === 'melee'
        ? knifeSwinging
          ? knifeIsHeavy
            ? 'STAB'
            : 'SLASH'
          : 'READY'
        : 'N/A',
    getMoveSpeedMultiplier: () => {
      if (switchPhase === 'HOLSTER' && pendingSlotIndex !== -1) {
        return slots[pendingSlotIndex].weapon.moveSpeedMultiplier || 1.0;
      }
      return slots[activeIndex].weapon.moveSpeedMultiplier || 1.0;
    },
    getAmmo: () => slots[activeIndex].ammo,
    getMaxAmmo: () =>
      slots[activeIndex].weapon.type === 'gun' ? slots[activeIndex].weapon.magazineSize : Infinity,
    getReserveAmmo: () => RESERVE_AMMO,
    isReloading: () => slots[activeIndex].reloading,
    getReloadProgress: () => {
      const s = slots[activeIndex];
      return s.reloading ? Math.min(1, s.reloadElapsed / s.weapon.reloadTime) : 0;
    },
    getCurrentSpread: () => (slots[activeIndex].weapon.type === 'gun' ? currentSpread : 0),
    getSpreadMultiplier: () => activeSpreadMultiplier,
    canFire: () =>
      switchPhase === 'IDLE' &&
      !slots[activeIndex].reloading &&
      elapsedGameTime >= slots[activeIndex].nextReadyTime &&
      globalSwitchCooldown <= 0,
    isSprintFiring: () => sprintFirePoseTimer > 0,
    getFireState: () => fireStateLabel,
    isAds: () => adsActive,
    isScoped: () => scopedActive,

    dispose() {
      cancelReload();
      emitter.clear();

      const defaultFov = settingsStore.get().fov;
      if (camera.fov !== defaultFov) {
        camera.fov = defaultFov;
        camera.updateProjectionMatrix();
      }

      for (const slot of tracerPool) {
        scene.remove(slot.line);
        slot.geo.dispose();
        slot.mat.dispose();
      }
      for (const slot of impactPool) {
        scene.remove(slot.mesh);
        slot.mat.dispose();
      }
      impactGeo.dispose();

      for (const slot of shellPool) {
        scene.remove(slot.mesh);
        slot.mat.dispose();
      }
      shellGeo.dispose();

      scene.remove(muzzleMesh);
      muzzleGeo.dispose();
      muzzleMat.dispose();
      scene.remove(muzzleLight);
    },
  };
}
