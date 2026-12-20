import * as THREE from 'three';
import { cloneCachedModel } from './modelLoader.js';

/**
 * Render static 3D preview thumbnails for weapon select cards using a single
 * shared offscreen WebGLRenderer, then dispose the temporary renderer.
 *
 * @param {Array<object>} weapons
 * @returns {Map<string, string>} weapon.id -> PNG data URL
 */
export function renderWeaponPreviews(weapons) {
  const previews = new Map();
  let renderer = null;

  try {
    const width = 260;
    const height = 140;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.05, 20);
    camera.position.set(0.65, 0.25, 0.72);
    camera.lookAt(0, 0, 0);

    const hemi = new THREE.HemisphereLight('#bae6fd', '#0f172a', 1.4);
    const dir = new THREE.DirectionalLight('#ffffff', 2.0);
    dir.position.set(1.5, 2.2, 2.0);
    const rim = new THREE.DirectionalLight('#38bdf8', 1.0);
    rim.position.set(-1.5, 0.8, -1.5);
    scene.add(hemi, dir, rim);

    for (const weapon of weapons) {
      const path = weapon.model?.path;
      if (!path) continue;
      const cloned = cloneCachedModel(path);
      if (!cloned) continue;

      // Normalize to fit preview frame nicely
      const box = new THREE.Box3().setFromObject(cloned.scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const longest = Math.max(size.x, size.y, size.z, 0.001);
      const fitScale = 0.72 / longest;

      const pivot = new THREE.Group();
      cloned.scene.position.sub(center);
      pivot.add(cloned.scene);
      pivot.scale.setScalar(fitScale);
      pivot.rotation.y = Math.PI * 0.42;

      scene.add(pivot);
      renderer.render(scene, camera);
      previews.set(weapon.id, renderer.domElement.toDataURL('image/png'));

      scene.remove(pivot);
      cloned.dispose();
    }
  } catch {
    // Fallback gracefully if offscreen WebGL context cannot be created
  } finally {
    if (renderer) renderer.dispose();
  }

  return previews;
}
