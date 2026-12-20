import * as THREE from 'three';
import { settingsStore } from '../settings/settingsStore.js';

const MAX_PARTICLES = 900;
const AMBIENT_DUST_RATE = 10; // particles per second

/**
 * Pooled GPU Particle System (THREE.Points)
 *
 * Uses pre-allocated typed arrays and a custom ShaderMaterial so emitters
 * never allocate per-frame objects. Supports gravity, size-over-life,
 * color-over-life, and particle density scaling from settingsStore.
 */
export function createParticleSystem(scene) {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  const sizes = new Float32Array(MAX_PARTICLES);
  const alphas = new Float32Array(MAX_PARTICLES);

  const vel = new Float32Array(MAX_PARTICLES * 3);
  const age = new Float32Array(MAX_PARTICLES);
  const life = new Float32Array(MAX_PARTICLES);
  const grav = new Float32Array(MAX_PARTICLES);
  const startSize = new Float32Array(MAX_PARTICLES);
  const endSize = new Float32Array(MAX_PARTICLES);
  const colorStart = new Float32Array(MAX_PARTICLES * 3);
  const colorEnd = new Float32Array(MAX_PARTICLES * 3);
  const active = new Uint8Array(MAX_PARTICLES);

  let cursor = 0;
  let activeCount = 0;
  let dustAccum = 0;
  const _tmpColor = new THREE.Color();
  const _tmpColor2 = new THREE.Color();

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);

  posAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aColor', colAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aAlpha', alphaAttr);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float uPixelRatio;

      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (180.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r2 = dot(cxy, cxy);
        if (r2 > 1.0) discard;
        float soft = 1.0 - r2;
        gl_FragColor = vec4(vColor, vAlpha * soft);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  function spawnParticle({
    x,
    y,
    z,
    vx,
    vy,
    vz,
    lifetime,
    gravity = 0,
    size0 = 0.16,
    size1 = 0.02,
    hexStart = '#ffffff',
    hexEnd = hexStart,
  }) {
    const idx = cursor;
    cursor = (cursor + 1) % MAX_PARTICLES;

    const i3 = idx * 3;
    positions[i3] = x;
    positions[i3 + 1] = y;
    positions[i3 + 2] = z;

    vel[i3] = vx;
    vel[i3 + 1] = vy;
    vel[i3 + 2] = vz;

    age[idx] = 0;
    life[idx] = lifetime;
    grav[idx] = gravity;
    startSize[idx] = size0;
    endSize[idx] = size1;

    _tmpColor.set(hexStart);
    _tmpColor2.set(hexEnd);
    colorStart[i3] = _tmpColor.r;
    colorStart[i3 + 1] = _tmpColor.g;
    colorStart[i3 + 2] = _tmpColor.b;
    colorEnd[i3] = _tmpColor2.r;
    colorEnd[i3 + 1] = _tmpColor2.g;
    colorEnd[i3 + 2] = _tmpColor2.b;

    colors[i3] = _tmpColor.r;
    colors[i3 + 1] = _tmpColor.g;
    colors[i3 + 2] = _tmpColor.b;
    sizes[idx] = size0;
    alphas[idx] = 1;
    active[idx] = 1;
  }

  function scaledCount(base) {
    return Math.max(1, Math.round(base * settingsStore.getParticleScale()));
  }

  return {
    emitMuzzleSparks(pos, dir, color) {
      const count = scaledCount(7);
      for (let i = 0; i < count; i++) {
        spawnParticle({
          x: pos.x,
          y: pos.y,
          z: pos.z,
          vx: dir.x * (5 + Math.random() * 5) + (Math.random() - 0.5) * 2.5,
          vy: dir.y * (5 + Math.random() * 5) + (Math.random() - 0.5) * 2.5,
          vz: dir.z * (5 + Math.random() * 5) + (Math.random() - 0.5) * 2.5,
          lifetime: 0.08 + Math.random() * 0.08,
          gravity: 3,
          size0: 0.14,
          size1: 0.01,
          hexStart: '#fef08a',
          hexEnd: color,
        });
      }
    },

    emitSurfaceImpact(pos, normal, color = '#38bdf8') {
      const count = scaledCount(8);
      for (let i = 0; i < count; i++) {
        spawnParticle({
          x: pos.x + normal.x * 0.03,
          y: pos.y + normal.y * 0.03,
          z: pos.z + normal.z * 0.03,
          vx: normal.x * (2 + Math.random() * 4) + (Math.random() - 0.5) * 3.5,
          vy: normal.y * (2 + Math.random() * 4) + Math.random() * 2.5,
          vz: normal.z * (2 + Math.random() * 4) + (Math.random() - 0.5) * 3.5,
          lifetime: 0.18 + Math.random() * 0.2,
          gravity: 9.5,
          size0: 0.15,
          size1: 0.02,
          hexStart: '#f8fafc',
          hexEnd: color,
        });
      }
    },

    emitBloodBurst(pos, color = '#ef4444', baseCount = 10) {
      const count = scaledCount(baseCount);
      for (let i = 0; i < count; i++) {
        spawnParticle({
          x: pos.x,
          y: pos.y,
          z: pos.z,
          vx: (Math.random() - 0.5) * 5.5,
          vy: Math.random() * 3.8 + 0.6,
          vz: (Math.random() - 0.5) * 5.5,
          lifetime: 0.3 + Math.random() * 0.25,
          gravity: 12,
          size0: 0.22,
          size1: 0.03,
          hexStart: color,
          hexEnd: '#450a0a',
        });
      }
    },

    emitEnemyExplosion(pos, color = '#ef4444', isBoss = false) {
      const count = scaledCount(isBoss ? 48 : 24);
      for (let i = 0; i < count; i++) {
        const speed = isBoss ? 9 : 6;
        spawnParticle({
          x: pos.x + (Math.random() - 0.5) * 0.4,
          y: pos.y + 0.8 + Math.random() * 0.8,
          z: pos.z + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * speed,
          vy: Math.random() * speed * 0.85 + 1.5,
          vz: (Math.random() - 0.5) * speed,
          lifetime: 0.45 + Math.random() * 0.4,
          gravity: 11,
          size0: isBoss ? 0.36 : 0.26,
          size1: 0.02,
          hexStart: '#fef08a',
          hexEnd: color,
        });
      }
    },

    emitPickupSparkle(pos, color = '#4ade80') {
      const count = scaledCount(14);
      for (let i = 0; i < count; i++) {
        spawnParticle({
          x: pos.x + (Math.random() - 0.5) * 0.4,
          y: pos.y + 0.4,
          z: pos.z + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 2.4,
          vy: 1.8 + Math.random() * 2.5,
          vz: (Math.random() - 0.5) * 2.4,
          lifetime: 0.35 + Math.random() * 0.25,
          gravity: -1.2,
          size0: 0.22,
          size1: 0.02,
          hexStart: '#ffffff',
          hexEnd: color,
        });
      }
    },

    update(dt, arenaHalfSize = 28, dustColor = '#38bdf8') {
      // Subtle ambient floating dust
      dustAccum += dt * AMBIENT_DUST_RATE * settingsStore.getParticleScale();
      while (dustAccum >= 1) {
        dustAccum -= 1;
        spawnParticle({
          x: (Math.random() * 2 - 1) * (arenaHalfSize - 2),
          y: 0.4 + Math.random() * 5.0,
          z: (Math.random() * 2 - 1) * (arenaHalfSize - 2),
          vx: (Math.random() - 0.5) * 0.35,
          vy: 0.15 + Math.random() * 0.25,
          vz: (Math.random() - 0.5) * 0.35,
          lifetime: 2.8 + Math.random() * 2.0,
          gravity: 0,
          size0: 0.12,
          size1: 0.04,
          hexStart: dustColor,
          hexEnd: '#1e293b',
        });
      }

      activeCount = 0;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (!active[i]) continue;

        age[i] += dt;
        if (age[i] >= life[i]) {
          active[i] = 0;
          alphas[i] = 0;
          continue;
        }

        activeCount += 1;
        const t = age[i] / life[i];
        const i3 = i * 3;

        vel[i3 + 1] -= grav[i] * dt;
        positions[i3] += vel[i3] * dt;
        positions[i3 + 1] += vel[i3 + 1] * dt;
        positions[i3 + 2] += vel[i3 + 2] * dt;

        // Bounce lightly off floor
        if (positions[i3 + 1] < 0.03) {
          positions[i3 + 1] = 0.03;
          vel[i3 + 1] = Math.abs(vel[i3 + 1]) * 0.35;
        }

        sizes[i] = startSize[i] + (endSize[i] - startSize[i]) * t;
        alphas[i] = 1 - t;

        colors[i3] = colorStart[i3] + (colorEnd[i3] - colorStart[i3]) * t;
        colors[i3 + 1] = colorStart[i3 + 1] + (colorEnd[i3 + 1] - colorStart[i3 + 1]) * t;
        colors[i3 + 2] = colorStart[i3 + 2] + (colorEnd[i3 + 2] - colorStart[i3 + 2]) * t;
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    },

    getActiveCount: () => activeCount,

    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
