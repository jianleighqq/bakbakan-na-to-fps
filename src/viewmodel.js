import * as THREE from 'three';

/**
 * First-Person Multi-Weapon Viewmodel Manager
 *
 * Builds primitive 3D models for all 3 loadout slots (Primary, Pistol, Knife)
 * once at game start inside an isolated depth-cleared viewmodel pass so
 * weapons never clip into walls. Handles draw, holster, sway, walk/sprint
 * bob, ADS, reload, gun recoil, and knife slash/stab animations.
 */
export function createViewmodel(loadout, aspect) {
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(60, aspect, 0.05, 10);

  const hemiLight = new THREE.HemisphereLight('#bae6fd', '#0f172a', 1.15);
  vmScene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#f8fafc', 1.45);
  keyLight.position.set(1.5, 2.5, 2);
  vmScene.add(keyLight);

  const geometries = [];
  const materials = [];
  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    materials.push(m);
    return m;
  };

  const darkMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.42,
      metalness: 0.65,
    })
  );
  const gunmetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.35,
      metalness: 0.75,
    })
  );
  const bladeMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.22,
      metalness: 0.9,
    })
  );
  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.8,
      metalness: 0.2,
    })
  );

  function buildWeaponGroup(weapon) {
    const group = new THREE.Group();
    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: weapon.color,
        emissive: weapon.color,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      })
    );

    const muzzleLocalOffset = new THREE.Vector3(0.24, -0.18, -0.75);

    function addBox(w, h, d, x, y, z, mat, rx = 0) {
      const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      group.add(mesh);
      return mesh;
    }

    function addCyl(rTop, rBot, len, x, y, z, mat, rx = Math.PI / 2) {
      const mesh = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(rTop, rBot, len, 12)),
        mat
      );
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      group.add(mesh);
      return mesh;
    }

    if (weapon.id === 'pistol') {
      addBox(0.065, 0.065, 0.28, 0, 0.03, -0.04, gunmetal);
      addBox(0.055, 0.04, 0.24, 0, -0.015, -0.02, darkMetal);
      addBox(0.048, 0.14, 0.065, 0, -0.09, 0.05, gripMat, 0.22);
      addCyl(0.014, 0.014, 0.08, 0, 0.03, -0.2, darkMetal);
      addBox(0.016, 0.014, 0.18, 0, 0.068, -0.04, accentMat);
      muzzleLocalOffset.set(0.22, -0.16, -0.62);
    } else if (weapon.id === 'assault-rifle') {
      addBox(0.075, 0.095, 0.42, 0, 0, -0.05, darkMetal);
      addBox(0.06, 0.085, 0.22, 0, -0.01, 0.24, gripMat);
      addBox(0.045, 0.13, 0.06, 0, -0.1, 0.07, gripMat, 0.2);
      addBox(0.042, 0.16, 0.075, 0, -0.12, -0.08, gunmetal, -0.15);
      addCyl(0.018, 0.018, 0.34, 0, 0.015, -0.4, gunmetal);
      addBox(0.05, 0.025, 0.36, 0, 0.06, -0.06, gunmetal);
      addBox(0.082, 0.022, 0.22, 0, 0.01, -0.08, accentMat);
      muzzleLocalOffset.set(0.23, -0.17, -0.95);
    } else if (weapon.id === 'shotgun') {
      addBox(0.09, 0.1, 0.36, 0, 0, 0, darkMetal);
      addBox(0.065, 0.09, 0.24, 0, -0.02, 0.27, gripMat);
      addCyl(0.024, 0.024, 0.46, 0, 0.025, -0.38, gunmetal);
      addCyl(0.02, 0.02, 0.38, 0, -0.022, -0.34, darkMetal);
      addBox(0.075, 0.055, 0.16, 0, -0.025, -0.28, gripMat);
      addBox(0.094, 0.02, 0.2, 0, 0.02, -0.02, accentMat);
      muzzleLocalOffset.set(0.24, -0.17, -0.98);
    } else if (weapon.id === 'sniper-rifle') {
      addBox(0.07, 0.085, 0.44, 0, 0, 0.02, darkMetal);
      addBox(0.055, 0.08, 0.26, 0, -0.01, 0.32, gripMat);
      addBox(0.045, 0.12, 0.055, 0, -0.095, 0.12, gripMat, 0.18);
      addCyl(0.016, 0.02, 0.62, 0, 0.015, -0.48, gunmetal);
      addCyl(0.028, 0.028, 0.28, 0, 0.085, -0.04, darkMetal);
      addCyl(0.034, 0.034, 0.06, 0, 0.085, -0.19, accentMat);
      addBox(0.074, 0.018, 0.28, 0, 0.01, -0.04, accentMat);
      muzzleLocalOffset.set(0.22, -0.17, -1.15);
    } else {
      // Combat Knife: handle, cross-guard, flattened metallic blade with glowing edge
      addBox(0.034, 0.042, 0.14, 0, -0.02, 0.06, gripMat, 0.18); // Handle
      addBox(0.075, 0.022, 0.022, 0, 0.015, -0.01, gunmetal); // Cross-guard
      addBox(0.012, 0.048, 0.26, 0, 0.045, -0.15, bladeMetal, -0.08); // Blade
      addBox(0.008, 0.01, 0.24, 0, 0.068, -0.15, accentMat, -0.08); // Glowing edge
      muzzleLocalOffset.set(0.22, -0.16, -0.5);
    }

    const hipPos =
      weapon.type === 'melee'
        ? new THREE.Vector3(0.24, -0.22, -0.42)
        : new THREE.Vector3(0.26, -0.24, -0.46);
    const adsPos = new THREE.Vector3(0.0, -0.145, -0.36);

    group.visible = false;
    vmScene.add(group);

    return {
      weapon,
      group,
      muzzleLocalOffset,
      hipPos,
      adsPos,
    };
  }

  const slotEntries = loadout.map((w) => buildWeaponGroup(w));
  let activeSlotIdx = 0;
  slotEntries[0].group.visible = true;

  // Shared animation state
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

  // Knife swing state
  let swingType = null; // 'slash-rtl' | 'slash-ltr' | 'stab'
  let swingElapsed = 0;
  let swingDuration = 0.35;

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
        isAds = false,
        isScoped = false,
        isReloading = false,
        reloadProgress = 0,
      }
    ) {
      const entry = slotEntries[activeSlotIdx];
      const weaponGroup = entry.group;
      weaponGroup.visible = !isScoped;

      // Holster & draw vertical offsets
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
      sprintBlend += ((isSprinting ? 1 : 0) - sprintBlend) * Math.min(1, dt * 10);

      const isMoving = speed > 0.4 && isGrounded;
      const bobFreq = isSprinting ? 13 : isMoving ? 9 : 1.8;
      bobTime += dt * bobFreq;

      const bobAmp = isSprinting ? 0.024 : isMoving ? 0.012 : 0.0025;
      const swayScale = 1 - adsBlend * 0.8;
      const bobX = Math.cos(bobTime * 0.5) * bobAmp * swayScale;
      const bobY = Math.abs(Math.sin(bobTime)) * bobAmp * 0.9 * swayScale;

      const recoilDecay = Math.exp(-16 * dt);
      recoilOffsetZ *= recoilDecay;
      recoilRotX *= recoilDecay;

      // Reload animation (guns)
      let reloadDipY = 0;
      let reloadRotX = 0;
      let reloadRotZ = 0;
      if (isReloading) {
        const wave = Math.sin(reloadProgress * Math.PI);
        reloadDipY = -0.18 * wave;
        reloadRotX = -0.55 * wave;
        reloadRotZ = 0.45 * wave;
      }

      // Knife swing animations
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
          swingOffsetX = (0.14 - t * 0.46) * arc;
          swingOffsetY = (0.08 - t * 0.18) * arc;
          swingOffsetZ = -0.14 * arc;
          swingRotY = (0.6 - t * 1.4) * arc;
          swingRotZ = 0.75 * arc;
        } else if (swingType === 'slash-ltr') {
          swingOffsetX = (-0.28 + t * 0.42) * arc;
          swingOffsetY = (0.06 - t * 0.14) * arc;
          swingOffsetZ = -0.14 * arc;
          swingRotY = (-0.6 + t * 1.4) * arc;
          swingRotZ = -0.75 * arc;
        } else {
          // Heavy stab: wind up back, then thrust forward
          const thrust = t < 0.35 ? -t / 0.35 : Math.sin(((t - 0.35) / 0.65) * Math.PI);
          swingOffsetZ = t < 0.35 ? 0.08 * (t / 0.35) : -0.28 * thrust;
          swingOffsetX = -0.1 * Math.max(0, thrust);
          swingRotX = t < 0.35 ? 0.25 : -0.45 * Math.max(0, thrust);
        }
        if (t >= 1) {
          swingType = null;
        }
      }

      weaponGroup.position.lerpVectors(entry.hipPos, entry.adsPos, adsBlend);
      weaponGroup.position.x += bobX - sprintBlend * 0.05 + swingOffsetX;
      weaponGroup.position.y += bobY + switchDrop - sprintBlend * 0.07 + reloadDipY + swingOffsetY;
      weaponGroup.position.z += recoilOffsetZ + swingOffsetZ;

      weaponGroup.rotation.x =
        recoilRotX - sprintBlend * 0.25 + reloadRotX + switchTilt + swingRotX;
      weaponGroup.rotation.y = sprintBlend * 0.35 + swingRotY;
      weaponGroup.rotation.z = sprintBlend * 0.2 + reloadRotZ + swingRotZ;
    },

    getMuzzleWorldPosition(worldCamera) {
      return worldCamera.localToWorld(slotEntries[activeSlotIdx].muzzleLocalOffset.clone());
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
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}
