import * as THREE from 'three';

/**
 * First-Person Weapon Viewmodel
 *
 * Builds a procedural primitive model for the selected weapon and renders it
 * in an isolated viewmodel scene/camera pass (clearing only depth) so the
 * weapon never clips into arena walls or crates.
 */
export function createViewmodel(weapon, aspect) {
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(60, aspect, 0.05, 10);

  // Dedicated lighting for the viewmodel pass
  const hemiLight = new THREE.HemisphereLight('#bae6fd', '#0f172a', 1.1);
  vmScene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#f8fafc', 1.4);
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
  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.8,
      metalness: 0.2,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: weapon.color,
      emissive: weapon.color,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    })
  );

  const weaponGroup = new THREE.Group();
  let muzzleLocalOffset = new THREE.Vector3(0.24, -0.18, -0.75);

  function addBox(w, h, d, x, y, z, mat, rx = 0) {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    weaponGroup.add(mesh);
    return mesh;
  }

  function addCyl(rTop, rBot, len, x, y, z, mat, rx = Math.PI / 2) {
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rTop, rBot, len, 12)),
      mat
    );
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    weaponGroup.add(mesh);
    return mesh;
  }

  // Build distinct primitive geometry per weapon id
  if (weapon.id === 'pistol') {
    // Compact slide, angled grip, short barrel, glowing top sight
    addBox(0.065, 0.065, 0.28, 0, 0.03, -0.04, gunmetal);
    addBox(0.055, 0.04, 0.24, 0, -0.015, -0.02, darkMetal);
    addBox(0.048, 0.14, 0.065, 0, -0.09, 0.05, gripMat, 0.22);
    addCyl(0.014, 0.014, 0.08, 0, 0.03, -0.2, darkMetal);
    addBox(0.016, 0.014, 0.18, 0, 0.068, -0.04, accentMat);
    muzzleLocalOffset.set(0.22, -0.16, -0.62);
  } else if (weapon.id === 'assault-rifle') {
    // Receiver, stock, magazine, long barrel, top rail, glowing side core
    addBox(0.075, 0.095, 0.42, 0, 0, -0.05, darkMetal);
    addBox(0.06, 0.085, 0.22, 0, -0.01, 0.24, gripMat); // Stock
    addBox(0.045, 0.13, 0.06, 0, -0.1, 0.07, gripMat, 0.2); // Grip
    addBox(0.042, 0.16, 0.075, 0, -0.12, -0.08, gunmetal, -0.15); // Magazine
    addCyl(0.018, 0.018, 0.34, 0, 0.015, -0.4, gunmetal); // Barrel
    addBox(0.05, 0.025, 0.36, 0, 0.06, -0.06, gunmetal); // Top rail
    addBox(0.082, 0.022, 0.22, 0, 0.01, -0.08, accentMat); // Accent strip
    muzzleLocalOffset.set(0.23, -0.17, -0.95);
  } else if (weapon.id === 'shotgun') {
    // Heavy receiver, thick barrel, under-barrel pump tube, stock
    addBox(0.09, 0.1, 0.36, 0, 0, 0, darkMetal);
    addBox(0.065, 0.09, 0.24, 0, -0.02, 0.27, gripMat); // Stock
    addCyl(0.024, 0.024, 0.46, 0, 0.025, -0.38, gunmetal); // Main barrel
    addCyl(0.02, 0.02, 0.38, 0, -0.022, -0.34, darkMetal); // Tube mag
    addBox(0.075, 0.055, 0.16, 0, -0.025, -0.28, gripMat); // Pump forend
    addBox(0.094, 0.02, 0.2, 0, 0.02, -0.02, accentMat); // Red accent strip
    muzzleLocalOffset.set(0.24, -0.17, -0.98);
  } else {
    // Sniper Rifle: long fluted barrel, scope cylinder, sleek receiver
    addBox(0.07, 0.085, 0.44, 0, 0, 0.02, darkMetal);
    addBox(0.055, 0.08, 0.26, 0, -0.01, 0.32, gripMat); // Stock
    addBox(0.045, 0.12, 0.055, 0, -0.095, 0.12, gripMat, 0.18); // Grip
    addCyl(0.016, 0.02, 0.62, 0, 0.015, -0.48, gunmetal); // Long barrel
    addCyl(0.028, 0.028, 0.28, 0, 0.085, -0.04, darkMetal); // Scope body
    addCyl(0.034, 0.034, 0.06, 0, 0.085, -0.19, accentMat); // Scope lens ring
    addBox(0.074, 0.018, 0.28, 0, 0.01, -0.04, accentMat); // Purple accent
    muzzleLocalOffset.set(0.22, -0.17, -1.15);
  }

  // Base resting offset in viewmodel camera space (lower-right)
  const hipPos = new THREE.Vector3(0.26, -0.24, -0.46);
  const adsPos = new THREE.Vector3(0.0, -0.145, -0.36);

  vmScene.add(weaponGroup);

  // Animation state
  let drawElapsed = 0;
  const drawDuration = 0.35;
  let bobTime = 0;
  let recoilOffsetZ = 0;
  let recoilRotX = 0;
  let adsBlend = 0;
  let sprintBlend = 0;

  return {
    /**
     * Trigger visual kickback when a shot is fired.
     * @param {number} [strength=1]
     */
    triggerRecoil(strength = 1) {
      recoilOffsetZ = Math.min(0.14, recoilOffsetZ + 0.055 * strength);
      recoilRotX = Math.min(0.26, recoilRotX + 0.11 * strength);
    },

    /**
     * Update viewmodel procedural animations.
     */
    update(dt, { speed = 0, isGrounded = true, isSprinting = false, isAds = false, isScoped = false, isReloading = false, reloadProgress = 0 }) {
      weaponGroup.visible = !isScoped;

      // Draw animation on spawn
      drawElapsed = Math.min(drawDuration, drawElapsed + dt);
      const drawT = drawElapsed / drawDuration;
      const drawEase = 1 - Math.pow(1 - drawT, 3);
      const drawDrop = (1 - drawEase) * -0.28;

      // Smoothly blend ADS and Sprint states
      adsBlend += ((isAds ? 1 : 0) - adsBlend) * Math.min(1, dt * 14);
      sprintBlend += ((isSprinting ? 1 : 0) - sprintBlend) * Math.min(1, dt * 10);

      // Idle sway & walk/sprint bob
      const isMoving = speed > 0.4 && isGrounded;
      const bobFreq = isSprinting ? 13 : isMoving ? 9 : 1.8;
      bobTime += dt * bobFreq;

      const bobAmp = isSprinting ? 0.024 : isMoving ? 0.012 : 0.0025;
      const swayScale = 1 - adsBlend * 0.8;
      const bobX = Math.cos(bobTime * 0.5) * bobAmp * swayScale;
      const bobY = Math.abs(Math.sin(bobTime)) * bobAmp * 0.9 * swayScale;

      // Recover shot recoil
      const recoilDecay = Math.exp(-16 * dt);
      recoilOffsetZ *= recoilDecay;
      recoilRotX *= recoilDecay;

      // Reload animation: dip down & tilt sideways
      let reloadDipY = 0;
      let reloadRotX = 0;
      let reloadRotZ = 0;
      if (isReloading) {
        const wave = Math.sin(reloadProgress * Math.PI);
        reloadDipY = -0.18 * wave;
        reloadRotX = -0.55 * wave;
        reloadRotZ = 0.45 * wave;
      }

      // Combine hip -> ADS position
      weaponGroup.position.lerpVectors(hipPos, adsPos, adsBlend);
      weaponGroup.position.x += bobX - sprintBlend * 0.05;
      weaponGroup.position.y += bobY + drawDrop - sprintBlend * 0.07 + reloadDipY;
      weaponGroup.position.z += recoilOffsetZ;

      // Combine rotations (sprint tilt, reload tilt, shot kick)
      weaponGroup.rotation.x =
        recoilRotX - sprintBlend * 0.25 + reloadRotX - (1 - drawEase) * 0.35;
      weaponGroup.rotation.y = sprintBlend * 0.35;
      weaponGroup.rotation.z = sprintBlend * 0.2 + reloadRotZ;
    },

    /**
     * Get muzzle origin in world space for tracers and muzzle flash.
     * @param {THREE.Camera} worldCamera
     * @returns {THREE.Vector3}
     */
    getMuzzleWorldPosition(worldCamera) {
      return worldCamera.localToWorld(muzzleLocalOffset.clone());
    },

    resize(newAspect) {
      vmCamera.aspect = newAspect;
      vmCamera.updateProjectionMatrix();
    },

    /**
     * Render the viewmodel on top of the main world scene without wall clipping.
     * @param {THREE.WebGLRenderer} renderer
     */
    render(renderer) {
      if (!weaponGroup.visible) return;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(vmScene, vmCamera);
      renderer.autoClear = true;
    },

    dispose() {
      vmScene.remove(weaponGroup);
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}
