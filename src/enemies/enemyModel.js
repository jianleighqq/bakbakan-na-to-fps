import * as THREE from 'three';

/**
 * Shared Geometry Cache for Enemy Models
 * Reusing primitive geometries across all enemy instances keeps memory flat
 * and draw setup fast even with 30+ enemies on screen.
 */
export function createEnemyGeometryCache() {
  const cache = {
    torsoGrunt: new THREE.BoxGeometry(0.75, 0.85, 0.45),
    torsoRunner: new THREE.BoxGeometry(0.54, 0.75, 0.36),
    torsoShooter: new THREE.BoxGeometry(0.62, 0.9, 0.4),

    headBox: new THREE.BoxGeometry(0.42, 0.42, 0.42),
    headRunner: new THREE.BoxGeometry(0.36, 0.38, 0.44),
    headShooter: new THREE.CylinderGeometry(0.22, 0.26, 0.44, 10),

    leg: new THREE.BoxGeometry(0.22, 0.72, 0.24),
    arm: new THREE.BoxGeometry(0.18, 0.65, 0.2),
    shoulder: new THREE.BoxGeometry(0.26, 0.26, 0.34),
    cannon: new THREE.CylinderGeometry(0.09, 0.11, 0.65, 10),
    eye: new THREE.SphereGeometry(0.055, 8, 8),
    visor: new THREE.BoxGeometry(0.28, 0.08, 0.06),
    ring: new THREE.RingGeometry(0.45, 0.72, 20),
  };

  return {
    cache,
    dispose() {
      for (const geo of Object.values(cache)) {
        geo.dispose();
      }
    },
  };
}

/**
 * Build a procedural primitive model for one enemy instance.
 * Tags the head and body hitbox meshes with `userData` for raycasting.
 */
export function createEnemyModel({ enemyId, type, geoCache }) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: type.color,
    roughness: 0.55,
    metalness: 0.35,
    transparent: true,
    opacity: 1,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.65,
    metalness: 0.45,
    transparent: true,
    opacity: 1,
  });
  const eyeMat = new THREE.MeshBasicMaterial({
    color: type.id === 'shooter' ? '#e879f9' : '#fef08a',
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: type.color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7,
  });

  // Spawn-in light ring on the floor
  const spawnRing = new THREE.Mesh(geoCache.ring, ringMat);
  spawnRing.rotation.x = -Math.PI / 2;
  spawnRing.position.y = 0.04;
  root.add(spawnRing);

  // Boss aura ring
  let bossAura = null;
  if (type.isBoss) {
    bossAura = new THREE.Mesh(geoCache.ring, ringMat);
    bossAura.rotation.x = -Math.PI / 2;
    bossAura.position.y = 0.06;
    bossAura.scale.setScalar(1.45);
    root.add(bossAura);
  }

  // 1. Torso (primary body hitbox)
  const torsoGeo =
    type.id === 'runner'
      ? geoCache.torsoRunner
      : type.id === 'shooter'
        ? geoCache.torsoShooter
        : geoCache.torsoGrunt;

  const bodyMesh = new THREE.Mesh(torsoGeo, bodyMat);
  bodyMesh.position.y = 1.12;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData = { enemyId, hitZone: 'body' };
  bodyPivot.add(bodyMesh);

  // 2. Head (headshot hitbox)
  const headGeo =
    type.id === 'runner'
      ? geoCache.headRunner
      : type.id === 'shooter'
        ? geoCache.headShooter
        : geoCache.headBox;

  const headMesh = new THREE.Mesh(headGeo, bodyMat);
  headMesh.position.set(0, 1.78, type.id === 'runner' ? 0.08 : 0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headMesh.userData = { enemyId, hitZone: 'head' };
  bodyPivot.add(headMesh);

  // Glowing eyes on front (+Z face of enemy)
  if (type.id === 'shooter') {
    const visor = new THREE.Mesh(geoCache.visor, eyeMat);
    visor.position.set(0, 0.02, 0.22);
    headMesh.add(visor);
  } else {
    const leftEye = new THREE.Mesh(geoCache.eye, eyeMat);
    leftEye.position.set(-0.09, 0.03, 0.21);
    const rightEye = new THREE.Mesh(geoCache.eye, eyeMat);
    rightEye.position.set(0.09, 0.03, 0.21);
    headMesh.add(leftEye, rightEye);
  }

  // 3. Limbs & type-specific silhouette details
  const leftLeg = new THREE.Mesh(geoCache.leg, darkMat);
  leftLeg.position.set(-0.18, 0.36, 0);
  leftLeg.castShadow = true;
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Mesh(geoCache.leg, darkMat);
  rightLeg.position.set(0.18, 0.36, 0);
  rightLeg.castShadow = true;
  bodyPivot.add(rightLeg);

  const leftArm = new THREE.Mesh(geoCache.arm, darkMat);
  leftArm.position.set(-0.46, 1.1, 0);
  leftArm.castShadow = true;
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Mesh(geoCache.arm, darkMat);
  rightArm.position.set(0.46, 1.1, 0);
  rightArm.castShadow = true;
  bodyPivot.add(rightArm);

  if (type.id === 'grunt') {
    const lPad = new THREE.Mesh(geoCache.shoulder, bodyMat);
    lPad.position.set(-0.48, 1.46, 0);
    const rPad = new THREE.Mesh(geoCache.shoulder, bodyMat);
    rPad.position.set(0.48, 1.46, 0);
    bodyPivot.add(lPad, rPad);
  } else if (type.id === 'runner') {
    // Forward-leaning aggressive posture
    bodyPivot.rotation.x = 0.18;
  } else if (type.id === 'shooter') {
    // Shoulder-mounted plasma cannon pointing forward (+Z)
    const cannon = new THREE.Mesh(geoCache.cannon, darkMat);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0.44, 1.54, 0.25);
    cannon.castShadow = true;
    bodyPivot.add(cannon);
  }

  root.scale.setScalar(type.scale);

  let walkCycle = Math.random() * Math.PI * 2;

  return {
    root,
    hitboxMeshes: [headMesh, bodyMesh],

    updateAnimation(dt, { state, speed, attackAnim, hitFlash, spawnProgress, deathProgress, hpRatio = 1 }) {
      // Spawn scale-in + floor ring
      if (state === 'SPAWNING') {
        const s = Math.max(0.05, spawnProgress) * type.scale;
        root.scale.setScalar(s);
        spawnRing.visible = true;
        spawnRing.scale.setScalar(0.6 + spawnProgress * 1.1);
        ringMat.opacity = (1 - spawnProgress) * 0.85;
      } else if (state === 'DEAD') {
        spawnRing.visible = false;
        if (bossAura) bossAura.visible = false;
        // Tip over backward and dissolve
        bodyPivot.rotation.x = THREE.MathUtils.lerp(0, -Math.PI / 2, Math.min(1, deathProgress * 1.6));
        bodyPivot.position.y = -0.35 * deathProgress;
        const fade = Math.max(0, 1 - Math.max(0, deathProgress - 0.25) * 1.35);
        bodyMat.opacity = fade;
        darkMat.opacity = fade;
        const fadeScale = Math.max(0.01, (1 - Math.max(0, deathProgress - 0.5) * 2) * type.scale);
        root.scale.setScalar(fadeScale);
      } else {
        spawnRing.visible = false;
        if (bossAura) {
          bossAura.visible = true;
          bossAura.rotation.z += dt * 1.8;
          ringMat.opacity = 0.45 + Math.sin(performance.now() * 0.006) * 0.2;
        }
        root.scale.setScalar(type.scale);
        if (state === 'JUMPING') {
          root.scale.set(type.scale * 0.92, type.scale * 1.12, type.scale * 0.92);
        } else if (state === 'LANDING') {
          root.scale.set(type.scale * 1.1, type.scale * 0.84, type.scale * 1.1);
        }
        bodyMat.opacity = 1;
        darkMat.opacity = 1;
        bodyPivot.position.y = 0;
        bodyPivot.rotation.x = type.id === 'runner' ? 0.18 : 0;
      }

      // Walk bob & limb swing
      if (state === 'CHASING' && speed > 0.2) {
        walkCycle += dt * speed * 2.1;
        const swing = Math.sin(walkCycle) * 0.55;
        leftLeg.rotation.x = swing;
        rightLeg.rotation.x = -swing;
        leftArm.rotation.x = -swing * 0.7;
        rightArm.rotation.x = swing * 0.7;
        bodyPivot.position.y = Math.abs(Math.sin(walkCycle)) * 0.06;
      } else if (state !== 'DEAD') {
        leftLeg.rotation.x *= 0.85;
        rightLeg.rotation.x *= 0.85;
        leftArm.rotation.x *= 0.85;
        rightArm.rotation.x *= 0.85;
      }

      // Attack lunge / arm swing
      if (attackAnim > 0 && state !== 'DEAD') {
        const lunge = Math.sin(attackAnim * Math.PI);
        leftArm.rotation.x -= lunge * 1.2;
        rightArm.rotation.x -= lunge * 1.2;
        bodyPivot.position.z = lunge * 0.18;
      } else {
        bodyPivot.position.z = 0;
      }

      // Hit flash (brief white emissive pulse) or low-health warning pulse
      if (hitFlash > 0) {
        bodyMat.emissive.setHex(0xffffff);
        bodyMat.emissiveIntensity = hitFlash * 0.9;
      } else if (hpRatio < 0.35 && state !== 'DEAD') {
        bodyMat.emissive.set(type.color);
        bodyMat.emissiveIntensity = 0.25 + Math.abs(Math.sin(performance.now() * 0.01)) * 0.45;
      } else {
        bodyMat.emissiveIntensity = 0;
      }
    },

    dispose() {
      bodyMat.dispose();
      darkMat.dispose();
      eyeMat.dispose();
      ringMat.dispose();
    },
  };
}
