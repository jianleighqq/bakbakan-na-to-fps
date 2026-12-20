import * as THREE from 'three';

// Reserve ammo constant (kept explicit so Step 5/6 can switch to finite ammo)
export const RESERVE_AMMO = Infinity;

const BASE_FOV = 75;
const DEFAULT_ADS_FOV = 55;
const SNIPER_ADS_FOV = 22;

const TRACER_POOL_SIZE = 16;
const TRACER_DURATION = 0.09;

const IMPACT_POOL_SIZE = 32;
const IMPACT_DURATION = 2.0;

const MUZZLE_FLASH_DURATION = 0.045;

// Per-weapon camera recoil tuning (radians)
const RECOIL_TUNING = {
  pistol: { pitch: 0.022, yaw: 0.008, bloom: 0.012 },
  'assault-rifle': { pitch: 0.018, yaw: 0.009, bloom: 0.008 },
  shotgun: { pitch: 0.065, yaw: 0.02, bloom: 0.02 },
  'sniper-rifle': { pitch: 0.095, yaw: 0.015, bloom: 0.03 },
};

/**
 * Create a lightweight event emitter.
 */
function createEmitter() {
  const listeners = new Map();

  return {
    on(event, handler) {
      if (!listeners.has(event)) {
        listeners.set(event, new Set());
      }
      listeners.get(event).add(handler);
      return () => listeners.get(event)?.delete(handler);
    },
    emit(event, payload) {
      const set = listeners.get(event);
      if (!set) return;
      for (const handler of set) {
        handler(payload);
      }
    },
    clear() {
      listeners.clear();
    },
  };
}

/**
 * Data-Driven Weapon System
 *
 * Manages firing, magazine/reload state, dynamic spread, hitscan raycasting,
 * ADS/scope zoom, camera recoil, and pooled tracer/impact/muzzle feedback.
 */
export function createWeaponSystem({ weapon, scene, camera, player, viewmodel, arena, enemyManager }) {
  const emitter = createEmitter();
  const raycaster = new THREE.Raycaster();
  raycaster.far = weapon.range;

  // Ammo & reload state
  let ammo = weapon.magazineSize;
  let reloading = false;
  let reloadElapsed = 0;
  let fireCooldown = 0;
  let recoilBloom = 0;
  let currentSpread = weapon.spread;
  let adsActive = false;
  let scopedActive = false;
  let fireStateLabel = 'READY';

  // Reusable math temporaries (avoids per-shot GC allocations)
  const shootOrigin = new THREE.Vector3();
  const shootDir = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const lookTarget = new THREE.Vector3();

  // =========================================================================
  // Pooled Visual Feedback (Tracers, Impact Marks, Muzzle Flash)
  // =========================================================================
  const tracerPool = [];
  for (let i = 0; i < TRACER_POOL_SIZE; i++) {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(6);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: weapon.color,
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
      color: weapon.color,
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

  const muzzleLight = new THREE.PointLight(weapon.color, 0, 7, 2);
  scene.add(muzzleLight);
  let muzzleFlashTimer = 0;

  function spawnTracer(start, end) {
    const slot = tracerPool[tracerCursor];
    tracerCursor = (tracerCursor + 1) % TRACER_POOL_SIZE;

    const attr = slot.geo.getAttribute('position');
    attr.setXYZ(0, start.x, start.y, start.z);
    attr.setXYZ(1, end.x, end.y, end.z);
    attr.needsUpdate = true;

    slot.mat.opacity = 0.85;
    slot.age = 0;
    slot.active = true;
    slot.line.visible = true;
  }

  function spawnImpact(point, normal) {
    const slot = impactPool[impactCursor];
    impactCursor = (impactCursor + 1) % IMPACT_POOL_SIZE;

    slot.mesh.position.copy(point).addScaledVector(normal, 0.012);
    lookTarget.copy(slot.mesh.position).add(normal);
    slot.mesh.lookAt(lookTarget);
    slot.mat.opacity = 0.9;
    slot.age = 0;
    slot.active = true;
    slot.mesh.visible = true;
  }

  function triggerMuzzleFlash(muzzlePos) {
    if (scopedActive) return;
    muzzleMesh.position.copy(muzzlePos);
    muzzleMesh.visible = true;
    muzzleMat.opacity = 0.95;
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
  }

  // =========================================================================
  // Reload & Shooting Logic
  // =========================================================================
  function startReload() {
    if (reloading || ammo >= weapon.magazineSize) return;
    reloading = true;
    reloadElapsed = 0;
    adsActive = false;
    scopedActive = false;
    emitter.emit('reload', { phase: 'start', weapon });
  }

  function cancelReload() {
    if (!reloading) return;
    reloading = false;
    reloadElapsed = 0;
    emitter.emit('reload', { phase: 'cancel', weapon });
  }

  /**
   * Compute damage with gentle falloff beyond 60% of weapon.range.
   */
  function computeDamage(distance) {
    const falloffStart = weapon.range * 0.6;
    if (distance <= falloffStart) return weapon.damage;
    const t = (distance - falloffStart) / (weapon.range - falloffStart);
    const scale = Math.max(0.4, 1 - t * 0.6);
    return Math.round(weapon.damage * scale);
  }

  function fireShot() {
    ammo -= 1;
    fireCooldown = 1 / weapon.fireRate;

    const tuning = RECOIL_TUNING[weapon.id] || RECOIL_TUNING.pistol;
    const yawKick = (Math.random() - 0.5) * 2 * tuning.yaw;
    player.addRecoil(tuning.pitch, yawKick);
    recoilBloom = Math.min(0.08, recoilBloom + tuning.bloom);

    viewmodel.triggerRecoil(weapon.id === 'sniper-rifle' ? 1.6 : weapon.id === 'shotgun' ? 1.4 : 1.0);

    // Compute camera basis vectors for cone spread
    camera.getWorldDirection(shootDir);
    shootOrigin.copy(camera.position);
    camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    const muzzleWorld = viewmodel.getMuzzleWorldPosition(camera);
    triggerMuzzleFlash(muzzleWorld);

    let anyEnemyHitThisShot = false;

    // Cast one ray per pellet (1 for rifles/pistol, 8 for shotgun)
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

      // Test enemy hitboxes and arena meshes, then take the closest hit so walls block shots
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
        const baseDmg = computeDamage(closestEnemy.distance);
        const result = enemyManager.handleWeaponHit(closestEnemy, baseDmg, pelletDir);

        spawnTracer(muzzleWorld, closestEnemy.point);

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

        const dmg = computeDamage(closestArena.distance);
        spawnTracer(muzzleWorld, closestArena.point);
        spawnImpact(closestArena.point, worldNormal);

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
        spawnTracer(muzzleWorld, endPoint);
      }
    }

    emitter.emit('shoot', {
      weapon,
      ammo,
      maxAmmo: weapon.magazineSize,
      hitEnemy: anyEnemyHitThisShot,
    });

    // Empty magazine triggers an automatic reload
    if (ammo <= 0) {
      startReload();
    }
  }

  return {
    /**
     * Subscribe to 'shoot', 'reload', or 'hit' events.
     */
    on: emitter.on,

    cancelReload,

    refillMagazine() {
      if (reloading) {
        reloading = false;
        reloadElapsed = 0;
      }
      ammo = weapon.magazineSize;
    },

    /**
     * Update cooldowns, reload progress, spread, ADS zoom, firing, and pools.
     */
    update(dt, input) {
      fireCooldown = Math.max(0, fireCooldown - dt);
      recoilBloom = Math.max(0, recoilBloom - dt * 0.08);

      // 1. Reload timer
      if (reloading) {
        reloadElapsed += dt;
        if (reloadElapsed >= weapon.reloadTime) {
          reloading = false;
          reloadElapsed = 0;
          ammo = weapon.magazineSize;
          emitter.emit('reload', { phase: 'complete', weapon });
        }
      } else if (input.consumeReloadPressed()) {
        startReload();
      }

      // 2. ADS & Sniper scope state (disabled while reloading or sprinting)
      const isSprinting = player.isSprinting();
      adsActive = input.isAdsHeld() && !reloading && !isSprinting;
      scopedActive = adsActive && weapon.id === 'sniper-rifle';

      const targetFov = adsActive
        ? weapon.id === 'sniper-rifle'
          ? SNIPER_ADS_FOV
          : DEFAULT_ADS_FOV
        : BASE_FOV;

      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14);
        camera.updateProjectionMatrix();
      }

      // 3. Dynamic spread calculation
      const vel = player.getVelocity();
      const horizSpeed = Math.hypot(vel.x, vel.z);
      const moveFactor = Math.min(1, horizSpeed / 7.5);

      let targetSpread = weapon.spread;
      if (adsActive) {
        targetSpread *= weapon.id === 'sniper-rifle' ? 0.05 : 0.3;
      }
      targetSpread += moveFactor * 0.025;
      if (isSprinting) targetSpread += 0.035;
      if (!player.isGrounded()) targetSpread += 0.04;
      targetSpread += recoilBloom;

      currentSpread += (targetSpread - currentSpread) * Math.min(1, dt * 14);

      // 4. Fire control (sprinting blocks firing)
      const wantsFire = weapon.automatic
        ? input.isPrimaryFireHeld()
        : input.consumePrimaryFirePressed();

      if (reloading) {
        fireStateLabel = 'RELOADING';
      } else if (isSprinting) {
        fireStateLabel = 'SPRINTING';
      } else if (fireCooldown > 0) {
        fireStateLabel = 'COOLDOWN';
      } else {
        fireStateLabel = 'READY';
      }

      if (wantsFire && !reloading && !isSprinting && fireCooldown <= 0) {
        if (ammo > 0) {
          fireShot();
        } else {
          startReload();
        }
      }

      // 5. Update tracers, impact marks, and muzzle flash
      updatePools(dt);
    },

    getAmmo: () => ammo,
    getMaxAmmo: () => weapon.magazineSize,
    getReserveAmmo: () => RESERVE_AMMO,
    isReloading: () => reloading,
    getReloadProgress: () => (reloading ? Math.min(1, reloadElapsed / weapon.reloadTime) : 0),
    getCurrentSpread: () => currentSpread,
    isAds: () => adsActive,
    isScoped: () => scopedActive,
    getSensitivityScale: () => (scopedActive ? 0.3 : adsActive ? 0.55 : 1),
    getFireState: () => fireStateLabel,

    dispose() {
      cancelReload();
      emitter.clear();

      // Reset camera FOV back to default
      if (camera.fov !== BASE_FOV) {
        camera.fov = BASE_FOV;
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

      scene.remove(muzzleMesh);
      muzzleGeo.dispose();
      muzzleMat.dispose();
      scene.remove(muzzleLight);
    },
  };
}
