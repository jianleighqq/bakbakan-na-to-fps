import * as THREE from 'three';
import { cloneCachedModel } from '../assets/modelLoader.js';

const AUTO_ROTATE_SPEED = 0.45; // rad/s
const RESUME_AUTO_ROTATE_DELAY = 2.5; // seconds after drag release

/**
 * Live 3D Holographic Preview Stage for the Loadout Terminal
 *
 * Created only while the menu is visible and disposed completely on game start.
 * Supports mouse drag rotation, auto-rotate (respecting prefers-reduced-motion),
 * accent-color re-tinting, holographic platform primitives, and optional
 * data-driven `callouts` projection.
 */
export function createMenuPreview3D({ canvas, calloutsLayer }) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer = null;
  let scene = null;
  let camera = null;
  let rafId = null;
  let resizeObserver = null;
  let disposed = false;
  let active = true;

  // Scene objects
  let platformGroup = null;
  let edgeRingMat = null;
  let innerRingMat = null;
  let coneMat = null;
  let rimLight = null;
  let weaponPivot = null;
  let currentCloneDispose = null;
  let fallbackGroup = null;
  const fallbackGeos = [];
  const fallbackMats = [];

  // Interaction & animation state
  let yaw = Math.PI * 0.35;
  let pitch = 0.08;
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let idleSinceDrag = RESUME_AUTO_ROTATE_DELAY;
  let switchPulse = 0;
  let currentWeapon = null;
  let lastFrameTime = performance.now();

  // Callout DOM elements (rebuilt only on weapon change)
  let calloutItems = [];
  const _projVec = new THREE.Vector3();

  function initThree() {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);
    camera.position.set(0, 0.55, 2.55);
    camera.lookAt(0, 0.14, 0);

    // Lighting: soft ambient + key + accent-tinted rim
    const hemi = new THREE.HemisphereLight('#bae6fd', '#0b1220', 1.25);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 2.0);
    key.position.set(2.2, 3.0, 2.5);
    scene.add(key);

    rimLight = new THREE.DirectionalLight('#38bdf8', 1.4);
    rimLight.position.set(-2.4, 1.4, -2.0);
    scene.add(rimLight);

    // Holographic platform from primitives
    platformGroup = new THREE.Group();
    platformGroup.position.y = -0.34;
    scene.add(platformGroup);

    const baseGeo = new THREE.CylinderGeometry(0.92, 1.06, 0.08, 36);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#0b1322',
      roughness: 0.45,
      metalness: 0.75,
    });
    const baseSlab = new THREE.Mesh(baseGeo, baseMat);
    platformGroup.add(baseSlab);

    const outerRingGeo = new THREE.RingGeometry(0.84, 0.9, 48);
    edgeRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, edgeRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.045;
    platformGroup.add(outerRing);

    const innerRingGeo = new THREE.RingGeometry(0.5, 0.53, 48);
    innerRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.046;
    platformGroup.add(innerRing);

    const coneGeo = new THREE.CylinderGeometry(0.82, 0.56, 0.9, 36, 1, true);
    coneMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.y = 0.48;
    platformGroup.add(cone);

    weaponPivot = new THREE.Group();
    weaponPivot.position.y = 0.22;
    scene.add(weaponPivot);

    // Track platform disposables
    fallbackGeos.push(baseGeo, outerRingGeo, innerRingGeo, coneGeo);
    fallbackMats.push(baseMat, edgeRingMat, innerRingMat, coneMat);
  }

  function clearCurrentWeaponModel() {
    while (weaponPivot.children.length > 0) {
      weaponPivot.remove(weaponPivot.children[0]);
    }
    if (currentCloneDispose) {
      currentCloneDispose();
      currentCloneDispose = null;
    }
    if (fallbackGroup) {
      fallbackGroup = null;
    }
  }

  function buildFallbackMesh(weapon) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: weapon.color,
      roughness: 0.4,
      metalness: 0.7,
    });
    const geo = new THREE.BoxGeometry(0.14, 0.18, 0.9);
    const mesh = new THREE.Mesh(geo, mat);
    g.add(mesh);
    fallbackGeos.push(geo);
    fallbackMats.push(mat);
    return g;
  }

  function rebuildCallouts(weapon) {
    if (!calloutsLayer) return;
    calloutsLayer.innerHTML = '';
    calloutItems = [];

    const list = weapon?.model?.callouts;
    if (!Array.isArray(list) || list.length === 0) return;

    for (const c of list) {
      const el = document.createElement('div');
      el.className = 'preview-callout';
      el.innerHTML = `<span class="callout-dot"></span><span class="callout-line"></span><span class="callout-label">${c.label}</span>`;
      calloutsLayer.appendChild(el);
      calloutItems.push({
        el,
        localPos: new THREE.Vector3(...(c.position || [0, 0, 0])),
      });
    }
  }

  function setWeapon(weapon) {
    if (disposed || !weapon) return;
    currentWeapon = weapon;

    // Tint platform & rim light to weapon color
    if (edgeRingMat) edgeRingMat.color.set(weapon.color);
    if (innerRingMat) innerRingMat.color.set(weapon.color);
    if (coneMat) coneMat.color.set(weapon.color);
    if (rimLight) rimLight.color.set(weapon.color);

    clearCurrentWeaponModel();

    const cloned = weapon.model?.path ? cloneCachedModel(weapon.model.path) : null;
    if (cloned) {
      currentCloneDispose = cloned.dispose;
      const box = new THREE.Box3().setFromObject(cloned.scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const longest = Math.max(size.x, size.y, size.z, 0.001);
      const fitScale = 1.32 / longest;
      cloned.scene.position.sub(center);
      cloned.scene.scale.setScalar(fitScale);
      weaponPivot.add(cloned.scene);
    } else {
      fallbackGroup = buildFallbackMesh(weapon);
      weaponPivot.add(fallbackGroup);
    }

    switchPulse = prefersReducedMotion ? 0 : 1.0;
    rebuildCallouts(weapon);
  }

  function updateSize() {
    if (!renderer || !camera) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function onPointerDown(e) {
    dragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    idleSinceDrag = 0;
    canvas.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    yaw += dx * 0.01;
    pitch = Math.max(-0.45, Math.min(0.45, pitch + dy * 0.008));
  }

  function onPointerUp(e) {
    dragging = false;
    canvas.releasePointerCapture?.(e.pointerId);
  }

  function renderLoop(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(renderLoop);

    if (!active || document.hidden) {
      lastFrameTime = now;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (!dragging) {
      idleSinceDrag += dt;
      if (!prefersReducedMotion && idleSinceDrag >= RESUME_AUTO_ROTATE_DELAY) {
        yaw += AUTO_ROTATE_SPEED * dt;
        pitch += (0.08 - pitch) * Math.min(1, dt * 2.5);
      }
    }

    if (switchPulse > 0) {
      switchPulse = Math.max(0, switchPulse - dt * 3.2);
    }

    const pulseScale = 1 + switchPulse * 0.06;
    weaponPivot.scale.setScalar(pulseScale);
    weaponPivot.rotation.set(pitch, yaw, 0);
    weaponPivot.position.y = prefersReducedMotion ? 0.22 : 0.22 + Math.sin(now * 0.002) * 0.03;

    if (coneMat) {
      coneMat.opacity = 0.12 + switchPulse * 0.16;
    }

    renderer.render(scene, camera);

    // Update optional data-driven callouts
    if (calloutItems.length > 0 && calloutsLayer) {
      const rect = canvas.getBoundingClientRect();
      weaponPivot.updateMatrixWorld(true);
      for (const item of calloutItems) {
        _projVec.copy(item.localPos).applyMatrix4(weaponPivot.matrixWorld).project(camera);
        if (_projVec.z > 1) {
          item.el.style.opacity = '0';
          continue;
        }
        const x = (_projVec.x * 0.5 + 0.5) * rect.width;
        const y = (-_projVec.y * 0.5 + 0.5) * rect.height;
        item.el.style.opacity = '1';
        item.el.style.transform = `translate(${x}px, ${y}px)`;
      }
    }
  }

  initThree();
  updateSize();

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(canvas);
  }

  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(renderLoop);

  return {
    setWeapon,
    refreshModel() {
      if (currentWeapon) setWeapon(currentWeapon);
    },
    setActive(isActive) {
      active = isActive;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      clearCurrentWeaponModel();
      for (const g of fallbackGeos) g.dispose();
      for (const m of fallbackMats) m.dispose();
      if (renderer) renderer.dispose();
    },
  };
}
