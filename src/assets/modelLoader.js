import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Weapon Model Loader & Cache
 *
 * Preloads .glb files once per session using GLTFLoader, caches the parsed
 * originals, and returns isolated clones (via SkeletonUtils when skinned)
 * whose cloned geometries/materials/textures can be disposed on menu return.
 */

const loader = new GLTFLoader();
const modelCache = new Map(); // path -> { scene, hasSkinned, failed }
const inFlight = new Map(); // path -> Promise

function hasSkinnedMesh(root) {
  let found = false;
  root.traverse((obj) => {
    if (obj.isSkinnedMesh) found = true;
  });
  return found;
}

/**
 * Load and cache a single .glb model path. Never rejects; returns null on failure.
 * @param {string} path
 * @returns {Promise<{ scene: THREE.Object3D, hasSkinned: boolean } | null>}
 */
export function loadModel(path) {
  if (!path) return Promise.resolve(null);
  if (modelCache.has(path)) {
    const entry = modelCache.get(path);
    return Promise.resolve(entry.failed ? null : entry);
  }
  if (inFlight.has(path)) {
    return inFlight.get(path);
  }

  const promise = new Promise((resolve) => {
    loader.load(
      path,
      (gltf) => {
        const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!root) {
          console.warn(`[ModelLoader] Empty GLB scene for ${path}; falling back to primitives.`);
          modelCache.set(path, { failed: true });
          resolve(null);
          return;
        }
        const entry = {
          scene: root,
          hasSkinned: hasSkinnedMesh(root),
          failed: false,
        };
        modelCache.set(path, entry);
        resolve(entry);
      },
      undefined,
      (err) => {
        console.warn(`[ModelLoader] Failed to load ${path}; falling back to primitives.`, err);
        modelCache.set(path, { failed: true });
        resolve(null);
      }
    );
  }).finally(() => {
    inFlight.delete(path);
  });

  inFlight.set(path, promise);
  return promise;
}

/**
 * Preload all weapon models in parallel and report progress (0..1).
 * @param {Array<object>} weapons
 * @param {(progress: number, loaded: number, total: number) => void} [onProgress]
 */
export async function preloadWeaponModels(weapons, onProgress) {
  const paths = Array.from(
    new Set(weapons.map((w) => w.model?.path).filter(Boolean))
  );
  const total = paths.length;
  if (total === 0) {
    if (onProgress) onProgress(1, 0, 0);
    return;
  }

  let loaded = 0;
  if (onProgress) onProgress(0, 0, total);

  await Promise.all(
    paths.map(async (p) => {
      await loadModel(p);
      loaded += 1;
      if (onProgress) onProgress(loaded / total, loaded, total);
    })
  );
}

/**
 * Clone a cached model for active use in a viewmodel or preview renderer.
 * Returns null if the model failed to load or is not cached.
 *
 * @param {string} path
 * @returns {{ scene: THREE.Object3D, dispose: () => void } | null}
 */
export function cloneCachedModel(path) {
  const entry = modelCache.get(path);
  if (!entry || entry.failed || !entry.scene) return null;

  const cloned = entry.hasSkinned ? skeletonClone(entry.scene) : entry.scene.clone(true);
  const disposables = {
    geometries: new Set(),
    materials: new Set(),
    textures: new Set(),
  };

  cloned.traverse((obj) => {
    if (!obj.isMesh) return;

    // Viewmodels should never be culled or cast world shadows
    obj.frustumCulled = false;
    obj.castShadow = false;
    obj.receiveShadow = false;

    if (obj.geometry) {
      obj.geometry = obj.geometry.clone();
      disposables.geometries.add(obj.geometry);
    }

    const cloneMat = (mat) => {
      if (!mat) return mat;
      const m = mat.clone();
      m.depthTest = true;
      m.depthWrite = true;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      disposables.materials.add(m);
      return m;
    };

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(cloneMat);
    } else {
      obj.material = cloneMat(obj.material);
    }
  });

  return {
    scene: cloned,
    dispose() {
      for (const geo of disposables.geometries) geo.dispose();
      for (const mat of disposables.materials) mat.dispose();
      for (const tex of disposables.textures) tex.dispose();
    },
  };
}
