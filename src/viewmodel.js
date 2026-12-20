import * as THREE from 'three';
import { cloneCachedModel } from './assets/modelLoader.js';

// Fraction of sprint lowering/tilt kept while actively firing during a sprint
const SPRINT_FIRE_POSE_BLEND = 0.35;
const CROUCH_POSE_OFFSET_Y = -0.025;
const CROUCH_POSE_OFFSET_Z = 0.02;

/**
 * First-Person Multi-Weapon Viewmodel Manager
 *
 * Uses loaded .glb models (auto-normalized to targetLength) with an automatic
 * fallback to primitive geometry if any model fails to load. Rendered in an
 * isolated depth-cleared pass with dedicated hemisphere + key + rim lighting.
 */
export function createViewmodel(loadout, aspect) {
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(60, aspect, 0.05, 10);

  // Dedicated 3-point lighting so PBR metal/plastic reads cleanly without washing out
  const hemiLight = new THREE.HemisphereLight('#bae6fd', '#1e293b', 1.35);
  vmScene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#ffffff', 1.8);
  keyLight.position.set(1.5, 2.5, 2.2);
  vmScene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#38bdf8', 0.9);
  rimLight.position.set(-2.0, 1.2, -1.5);
  vmScene.add(rimLight);

  const geometries = [];
  const materials = [];
  const clonedDisposers = [];

  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    materials.push(m);
    return m;
  };

  // Shared primitive fallback materials
  const darkMetal = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.65 }));
  const gunmetal = trackMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.75 }));
  const bladeMetal = trackMat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.9 }));
  const gripMat = trackMat(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8, metalness: 0.2 }));

  function buildPrimitiveFallback(weapon, parent) {
    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: weapon.color,
        emissive: weapon.color,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      })
    );
    const addBox = (w, h, d, x, y, z, mat, rx = 0) => {
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      m.frustumCulled = false;
      parent.add(m);
    };
    const addCyl = (rt, rb, len, x, y, z, mat, rx = Math.PI / 2) => {
      const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rt, rb, len, 12)), mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      m.frustumCulled = false;
      parent.add(m);
    };

    if (weapon.id === 'pistol') {
      addBox(0.065, 0.065, 0.28, 0, 0.03, -0.04, gunmetal);
      addBox(0.048, 0.14, 0.065, 0, -0.09, 0.05, gripMat, 0.22);
      addCyl(0.014, 0.014, 0.08, 0, 0.03, -0.2, darkMetal);
      addBox(0.016, 0.014, 0.18, 0, 0.068, -0.04, accentMat);
    } else if (weapon.id === 'assault-rifle') {
      addBox(0.075, 0.095, 0.42, 0, 0, -0.05, darkMetal);
      addBox(0.06, 0.085, 0.22, 0, -0.01, 0.24, gripMat);
      addBox(0.042, 0.16, 0.075, 0, -0.12, -0.08, gunmetal, -0.15);
      addCyl(0.018, 0.018, 0.34, 0, 0.015, -0.4, gunmetal);
      addBox(0.082, 0.022, 0.22, 0, 0.01, -0.08, accentMat);
    } else if (weapon.id === 'shotgun') {
      addBox(0.09, 0.1, 0.36, 0, 0, 0, darkMetal);
      addBox(0.065, 0.09, 0.24, 0, -0.02, 0.27, gripMat);
      addCyl(0.024, 0.024, 0.46, 0, 0.025, -0.38, gunmetal);
      addBox(0.094, 0.02, 0.2, 0, 0.02, -0.02, accentMat);
    } else if (weapon.id === 'sniper-rifle') {
      addBox(0.07, 0.085, 0.44, 0, 0, 0.02, darkMetal);
      addCyl(0.016, 0.02, 0.62, 0, 0.015, -0.48, gunmetal);
      addCyl(0.028, 0.028, 0.28, 0, 0.085, -0.04, darkMetal);
      addBox(0.074, 0.018, 0.28, 0, 0.01, -0.04, accentMat);
    } else {
      addBox(0.034, 0.042, 0.14, 0, -0.02, 0.06, gripMat, 0.18);
      addBox(0.012, 0.048, 0.26, 0, 0.045, -0.15, bladeMetal, -0.08);
      addBox(0.008, 0.01, 0.24, 0, 0.068, -0.15, accentMat, -0.08);
    }
  }

  function buildWeaponGroup(weapon) {
    const group = new THREE.Group();
    const modelPivot = new THREE.Group();
    group.add(modelPivot);

    const cfg = weapon.model || {};
    const posOffset = [...(cfg.positionOffset || [0, 0, 0])];
    const rotDeg = [...(cfg.rotationOffsetDeg || [0, 0, 0])];
    const userScale = cfg.scale || 1.0;
    let normScale = 1.0;

    let muzzleLocal = new THREE.Vector3(...(cfg.muzzleOffset || [0, 0.03, -0.4]));
    let ejectLocal = new THREE.Vector3(...(cfg.ejectOffset || [0.04, 0.03, -0.04]));

    const cloned = cfg.path ? cloneCachedModel(cfg.path) : null;
    if (cloned) {
      clonedDisposers.push(cloned.dispose);

      // Compute bounding box and normalize longest axis to targetLength
      const box = new THREE.Box3().setFromObject(cloned.scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      const longest = Math.max(size.x, size.y, size.z, 0.001);
      normScale = (cfg.targetLength || 0.5) / longest;

      modelPivot.add(cloned.scene);

      // Check for optional Muzzle / Eject marker nodes inside the GLB
      const muzzleNode = cloned.scene.getObjectByName('Muzzle');
      if (muzzleNode) {
        muzzleNode.getWorldPosition(muzzleLocal);
      }
      const ejectNode = cloned.scene.getObjectByName('Eject');
      if (ejectNode) {
        ejectNode.getWorldPosition(ejectLocal);
      }
    } else {
      buildPrimitiveFallback(weapon, modelPivot);
    }

    function applyModelTransform() {
      modelPivot.scale.setScalar(normScale * scaleMultiplier);
      modelPivot.position.set(posOffset[0], posOffset[1], posOffset[2]);
      modelPivot.rotation.set(
        THREE.MathUtils.degToRad(rotDeg[0]),
        THREE.MathUtils.degToRad(rotDeg[1]),
        THREE.MathUtils.degToRad(rotDeg[2])
      );
    }

    let scaleMultiplier = userScale;
    applyModelTransform();

    // Anchor nodes inside weaponGroup so muzzle/eject track live animations
    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.copy(muzzleLocal);
    group.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.copy(ejectLocal);
    group.add(ejectAnchor);

    const hipPos =
      weapon.type === 'melee'
        ? new THREE.Vector3(0.24, -0.22, -0.42)
        : new THREE.Vector3(0.26, -0.24, -0.46);
    const adsBase = new THREE.Vector3(0.0, -0.145, -0.36);
    if (cfg.adsPositionOffset) {
      adsBase.x += cfg.adsPositionOffset[0];
      adsBase.y += cfg.adsPositionOffset[1];
      adsBase.z += cfg.adsPositionOffset[2];
    }

    group.visible = false;
    vmScene.add(group);

    return {
      weapon,
      group,
      modelPivot,
      muzzleAnchor,
      ejectAnchor,
      hipPos,
      adsPos: adsBase,
      posOffset,
      rotDeg,
      getScale: () => scaleMultiplier,
      setScale: (s) => {
        scaleMultiplier = Math.max(0.2, Math.min(3.0, s));
        applyModelTransform();
      },
      applyModelTransform,
    };
  }

  const slotEntries = loadout.map((w) => buildWeaponGroup(w));
  let activeSlotIdx = 0;
  slotEntries[0].group.visible = true;

  // Animation state
  let drawElapsed = 0;
  let drawDuration = loadout[0].drawTime || 0.35;
  let holsterActive = false;
  let holsterElapsed = 0;
  let holsterDuration = 0.15;

  let bobTime = 0;
  let recoilOffsetZ = 0;
  let recoilRotX = 0;
  let adsBlend = 0;
  let sprintBlend = 0;

  let swingType = null; // 'slash-rtl' | 'slash-ltr' | 'stab'
  let swingElapsed = 0;
  let swingDuration = 0.35;

  const _tmpAnchorPos = new THREE.Vector3();

  return {
    setActiveSlot(slotIndex) {
      activeSlotIdx = slotIndex;
      for (let i = 0; i < slotEntries.length; i++) {
        slotEntries[i].group.visible = i === activeSlotIdx;
      }
      holsterActive = false;
      recoilOffsetZ = 0;
      recoilRotX = 0;
      adsBlend = 0;
      swingType = null;
    },

    startHolster(duration = 0.15) {
      holsterActive = true;
      holsterElapsed = 0;
      holsterDuration = Math.max(0.05, duration);
      swingType = null;
    },

    startDraw(duration = 0.35) {
      holsterActive = false;
      drawElapsed = 0;
      drawDuration = Math.max(0.05, duration);
    },

    triggerRecoil(strength = 1) {
      recoilOffsetZ = Math.min(0.14, recoilOffsetZ + 0.055 * strength);
      recoilRotX = Math.min(0.26, recoilRotX + 0.11 * strength);
    },

    triggerKnifeSwing(type, duration = 0.36) {
      swingType = type;
      swingElapsed = 0;
      swingDuration = Math.max(0.1, duration);
    },

    update(
      dt,
      {
        speed = 0,
        isGrounded = true,
        isSprinting = false,
        isSprintFiring = false,
        crouchAmount = 0,
        isAds = false,
        isScoped = false,
        isReloading = false,
        reloadProgress = 0,
      }
    ) {
      const entry = slotEntries[activeSlotIdx];
      const weaponGroup = entry.group;
      weaponGroup.visible = !isScoped;

      let switchDrop = 0;
      let switchTilt = 0;

      if (holsterActive) {
        holsterElapsed = Math.min(holsterDuration, holsterElapsed + dt);
        const t = holsterElapsed / holsterDuration;
        const ease = t * t;
        switchDrop = ease * -0.34;
        switchTilt = ease * -0.45;
      } else {
        drawElapsed = Math.min(drawDuration, drawElapsed + dt);
        const t = drawElapsed / drawDuration;
        const ease = 1 - Math.pow(1 - t, 3);
        switchDrop = (1 - ease) * -0.3;
        switchTilt = (1 - ease) * -0.35;
      }

      adsBlend += ((isAds ? 1 : 0) - adsBlend) * Math.min(1, dt * 14);
      const targetSprintPose = isSprinting
        ? isSprintFiring
          ? SPRINT_FIRE_POSE_BLEND
          : 1
        : 0;
      sprintBlend += (targetSprintPose - sprintBlend) * Math.min(1, dt * 12);

      const isMoving = speed > 0.4 && isGrounded;
      const bobFreq = isSprinting ? 13 : isMoving ? 9 : 1.8;
      bobTime += dt * bobFreq;

      const recoilSuppress = Math.max(0.35, 1 - recoilOffsetZ * 6);
      const crouchBobScale = 1 - crouchAmount * 0.45;
      const bobAmp =
        (isSprinting ? 0.024 : isMoving ? 0.012 : 0.0025) * recoilSuppress * crouchBobScale;
      const swayScale = 1 - adsBlend * 0.8;
      const bobX = Math.cos(bobTime * 0.5) * bobAmp * swayScale;
      const bobY = Math.abs(Math.sin(bobTime)) * bobAmp * 0.9 * swayScale;

      const recoilDecay = Math.exp(-16 * dt);
      recoilOffsetZ *= recoilDecay;
      recoilRotX *= recoilDecay;

      let reloadDipY = 0;
      let reloadRotX = 0;
      let reloadRotZ = 0;
      if (isReloading) {
        const wave = Math.sin(reloadProgress * Math.PI);
        reloadDipY = -0.18 * wave;
        reloadRotX = -0.55 * wave;
        reloadRotZ = 0.45 * wave;
      }

      // Karambit slash & curved stab animations
      let swingOffsetX = 0;
      let swingOffsetY = 0;
      let swingOffsetZ = 0;
      let swingRotX = 0;
      let swingRotY = 0;
      let swingRotZ = 0;

      if (swingType) {
        swingElapsed += dt;
        const t = Math.min(1, swingElapsed / swingDuration);
        const arc = Math.sin(t * Math.PI);
        if (swingType === 'slash-rtl') {
          swingOffsetX = (0.15 - t * 0.48) * arc;
          swingOffsetY = (0.09 - t * 0.2) * arc;
          swingOffsetZ = -0.15 * arc;
          swingRotY = (0.65 - t * 1.55) * arc;
          swingRotZ = 0.9 * arc;
        } else if (swingType === 'slash-ltr') {
          swingOffsetX = (-0.3 + t * 0.44) * arc;
          swingOffsetY = (0.07 - t * 0.16) * arc;
          swingOffsetZ = -0.15 * arc;
          swingRotY = (-0.65 + t * 1.55) * arc;
          swingRotZ = -0.9 * arc;
        } else {
          // Karambit curved-blade forward hook stab
          const thrust = t < 0.32 ? -t / 0.32 : Math.sin(((t - 0.32) / 0.68) * Math.PI);
          swingOffsetZ = t < 0.32 ? 0.08 * (t / 0.32) : -0.3 * thrust;
          swingOffsetX = -0.11 * Math.max(0, thrust);
          swingRotX = t < 0.32 ? 0.28 : -0.55 * Math.max(0, thrust);
          swingRotZ = 0.35 * Math.max(0, thrust);
        }
        if (t >= 1) {
          swingType = null;
        }
      }

      weaponGroup.position.lerpVectors(entry.hipPos, entry.adsPos, adsBlend);
      weaponGroup.position.x += bobX - sprintBlend * 0.05 + swingOffsetX;
      weaponGroup.position.y +=
        bobY +
        switchDrop -
        sprintBlend * 0.07 +
        reloadDipY +
        swingOffsetY +
        CROUCH_POSE_OFFSET_Y * crouchAmount * (1 - adsBlend);
      weaponGroup.position.z +=
        recoilOffsetZ + swingOffsetZ + CROUCH_POSE_OFFSET_Z * crouchAmount * (1 - adsBlend);

      weaponGroup.rotation.x =
        recoilRotX - sprintBlend * 0.25 + reloadRotX + switchTilt + swingRotX;
      weaponGroup.rotation.y = sprintBlend * 0.35 + swingRotY;
      weaponGroup.rotation.z = sprintBlend * 0.2 + reloadRotZ + swingRotZ;

      weaponGroup.updateMatrixWorld(true);
    },

    getMuzzleWorldPosition(worldCamera) {
      const entry = slotEntries[activeSlotIdx];
      _tmpAnchorPos.copy(entry.muzzleAnchor.position).applyMatrix4(entry.group.matrixWorld);
      return worldCamera.localToWorld(_tmpAnchorPos.clone());
    },

    getEjectWorldPosition(worldCamera) {
      const entry = slotEntries[activeSlotIdx];
      _tmpAnchorPos.copy(entry.ejectAnchor.position).applyMatrix4(entry.group.matrixWorld);
      return worldCamera.localToWorld(_tmpAnchorPos.clone());
    },

    // Dev F4 Model Tuner helpers
    nudgeActiveModel(dx, dy, dz, rxDeg, ryDeg, rzDeg, dScale) {
      const e = slotEntries[activeSlotIdx];
      e.posOffset[0] = Number((e.posOffset[0] + dx).toFixed(3));
      e.posOffset[1] = Number((e.posOffset[1] + dy).toFixed(3));
      e.posOffset[2] = Number((e.posOffset[2] + dz).toFixed(3));
      e.rotDeg[0] = Number((e.rotDeg[0] + rxDeg).toFixed(1));
      e.rotDeg[1] = Number((e.rotDeg[1] + ryDeg).toFixed(1));
      e.rotDeg[2] = Number((e.rotDeg[2] + rzDeg).toFixed(1));
      if (dScale !== 0) e.setScale(Number((e.getScale() + dScale).toFixed(2)));
      else e.applyModelTransform();
    },

    getActiveModelConfig() {
      const e = slotEntries[activeSlotIdx];
      return {
        id: e.weapon.id,
        scale: e.getScale(),
        positionOffset: [...e.posOffset],
        rotationOffsetDeg: [...e.rotDeg],
      };
    },

    resize(newAspect) {
      vmCamera.aspect = newAspect;
      vmCamera.updateProjectionMatrix();
    },

    render(renderer) {
      const entry = slotEntries[activeSlotIdx];
      if (!entry.group.visible) return;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(vmScene, vmCamera);
      renderer.autoClear = true;
    },

    dispose() {
      for (const entry of slotEntries) {
        vmScene.remove(entry.group);
      }
      for (const disposeClone of clonedDisposers) {
        disposeClone();
      }
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}
