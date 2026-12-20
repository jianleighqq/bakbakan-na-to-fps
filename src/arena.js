import * as THREE from 'three';
import { getDefaultLevel } from './levels/index.js';
import { validateAndNormalizeLevel } from './levels/levelSchema.js';

export const ARENA_SIZE = 60;
export const ARENA_HALF_SIZE = ARENA_SIZE / 2;

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Create a procedural tiled sci-fi floor texture using an offscreen Canvas.
 */
function createFloorTexture(theme, arenaSize) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.floorBaseColor;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = theme.floorTileColor;
  ctx.fillRect(10, 10, size - 20, size - 20);

  ctx.strokeStyle = hexToRgba(theme.floorGridColor, 0.08);
  ctx.lineWidth = 1;
  for (let i = 64; i < size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = hexToRgba(theme.floorGridColor, 0.35);
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  ctx.fillStyle = hexToRgba(theme.floorGridColor, 0.55);
  const tick = 16;
  ctx.fillRect(8, 8, tick, 3);
  ctx.fillRect(8, 8, 3, tick);
  ctx.fillRect(size - 8 - tick, size - 11, tick, 3);
  ctx.fillRect(size - 11, size - 8 - tick, 3, tick);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  const repeats = Math.max(4, Math.round(arenaSize / 4));
  texture.repeat.set(repeats, repeats);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Create a procedural vertical gradient texture for the dark sci-fi sky.
 */
function createSkyGradientTexture(theme) {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0.0, theme.skyTopColor);
  gradient.addColorStop(0.45, theme.skyMidColor);
  gradient.addColorStop(0.75, theme.skyBottomColor);
  gradient.addColorStop(1.0, theme.skyTopColor);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 16, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function getRoleDefaultColor(role, theme) {
  switch (role) {
    case 'wall':
      return theme.wallColor;
    case 'pillar':
      return theme.pillarColor;
    case 'low-wall':
      return theme.coverColor;
    case 'platform':
      return theme.platformColor;
    default:
      return theme.crateColor;
  }
}

/**
 * Build the arena from a data-driven level layout object.
 * Returns colliders, raycastable meshes, spawn points, update, and dispose.
 */
export function createArena(scene, rawLayout = null) {
  const layout = validateAndNormalizeLevel(rawLayout || getDefaultLevel(), getDefaultLevel());
  const { arenaSize, theme } = layout;
  const arenaHalfSize = arenaSize / 2;

  const root = new THREE.Group();
  scene.add(root);

  const colliders = [];
  const meshes = [];
  const geometries = [];
  const materials = [];
  const textures = [];
  const materialCache = new Map();

  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    materials.push(m);
    return m;
  };
  const trackTex = (t) => {
    textures.push(t);
    return t;
  };

  function getPresetMaterial(preset, colorHex) {
    const key = `${preset}:${colorHex}`;
    if (materialCache.has(key)) return materialCache.get(key);

    let mat;
    if (preset === 'metal') {
      mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5, metalness: 0.55 });
    } else if (preset === 'concrete') {
      mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.88, metalness: 0.08 });
    } else if (preset === 'neon-trim') {
      mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.5,
        roughness: 0.3,
        metalness: 0.35,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.62, metalness: 0.38 });
    }
    trackMat(mat);
    materialCache.set(key, mat);
    return mat;
  }

  // Sky & Fog
  const skyTexture = trackTex(createSkyGradientTexture(theme));
  scene.background = skyTexture;
  scene.fog = new THREE.Fog(theme.fogColor, theme.fogNear, theme.fogFar);

  // Lighting
  const hemiLight = new THREE.HemisphereLight(
    theme.ambientColor,
    theme.ambientGroundColor,
    theme.ambientIntensity
  );
  root.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(theme.dirColor, theme.dirIntensity);
  dirLight.position.set(18, 32, 14);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  const shadowExtent = arenaHalfSize + 4;
  dirLight.shadow.camera.left = -shadowExtent;
  dirLight.shadow.camera.right = shadowExtent;
  dirLight.shadow.camera.top = shadowExtent;
  dirLight.shadow.camera.bottom = -shadowExtent;
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 90;
  dirLight.shadow.bias = -0.0005;
  root.add(dirLight);

  // Floor
  const floorTex = trackTex(createFloorTexture(theme, arenaSize));
  const floorGeo = trackGeo(new THREE.PlaneGeometry(arenaSize, arenaSize));
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.78,
      metalness: 0.22,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  meshes.push(floor);

  const animatedLights = [];
  const animatedRings = [];
  const animatedStrips = [];

  for (let i = 0; i < layout.pieces.length; i++) {
    const p = layout.pieces[i];

    if (p.type === 'box') {
      const [x, y, z] = p.position;
      const [w, h, d] = p.size;
      const rotDeg = p.rotationY || 0;
      const swap = rotDeg === 90 || rotDeg === 270;
      const effW = swap ? d : w;
      const effD = swap ? w : d;

      const color = p.color || getRoleDefaultColor(p.role, theme);
      const mat = getPresetMaterial(p.materialPreset, color);

      const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y + h / 2, z);
      mesh.rotation.y = THREE.MathUtils.degToRad(rotDeg);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      meshes.push(mesh);

      colliders.push({
        type: 'box',
        minX: x - effW / 2,
        maxX: x + effW / 2,
        minY: y,
        maxY: y + h,
        minZ: z - effD / 2,
        maxZ: z + effD / 2,
      });
    } else if (p.type === 'ramp') {
      const [x, y, z] = p.position;
      const { width, length, height, direction } = p;
      const color = p.color || theme.platformColor;
      const mat = getPresetMaterial(p.materialPreset, color);

      // Build wedge rising from xLocal = -length/2 (y=0) to +length/2 (y=height)
      const shape = new THREE.Shape();
      shape.moveTo(-length / 2, 0);
      shape.lineTo(length / 2, 0);
      shape.lineTo(length / 2, height);
      shape.closePath();

      const rampGeo = trackGeo(
        new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
      );
      rampGeo.translate(0, 0, -width / 2);

      const mesh = new THREE.Mesh(rampGeo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      let rotY = 0;
      let axis = 'x';
      let dir = 1;
      if (direction === 'x-') {
        rotY = Math.PI;
        axis = 'x';
        dir = -1;
      } else if (direction === 'z+') {
        rotY = -Math.PI / 2;
        axis = 'z';
        dir = 1;
      } else if (direction === 'z-') {
        rotY = Math.PI / 2;
        axis = 'z';
        dir = -1;
      }
      mesh.rotation.y = rotY;
      root.add(mesh);
      meshes.push(mesh);

      const halfX = axis === 'x' ? length / 2 : width / 2;
      const halfZ = axis === 'z' ? length / 2 : width / 2;
      colliders.push({
        type: 'ramp',
        minX: x - halfX,
        maxX: x + halfX,
        minZ: z - halfZ,
        maxZ: z + halfZ,
        baseY: y,
        topY: y + height,
        axis,
        dir,
      });
    } else if (p.type === 'stairs') {
      const [x, y, z] = p.position;
      const { width, length, height, direction } = p;
      const steps = p.steps || 8;
      const color = p.color || theme.platformColor;
      const mat = getPresetMaterial(p.materialPreset, color);

      const axis = direction === 'z+' || direction === 'z-' ? 'z' : 'x';
      const dir = direction === 'x-' || direction === 'z-' ? -1 : 1;
      const stepLen = length / steps;
      const stepH = height / steps;

      for (let s = 0; s < steps; s++) {
        const curH = stepH * (s + 1);
        const offsetAlong = (-length / 2 + stepLen * (s + 0.5)) * dir;
        const sx = axis === 'x' ? x + offsetAlong : x;
        const sz = axis === 'z' ? z + offsetAlong : z;
        const bw = axis === 'x' ? stepLen : width;
        const bd = axis === 'z' ? stepLen : width;

        const geo = trackGeo(new THREE.BoxGeometry(bw, curH, bd));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(sx, y + curH / 2, sz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
        meshes.push(mesh);
      }

      const halfX = axis === 'x' ? length / 2 : width / 2;
      const halfZ = axis === 'z' ? length / 2 : width / 2;
      colliders.push({
        type: 'ramp',
        minX: x - halfX,
        maxX: x + halfX,
        minZ: z - halfZ,
        maxZ: z + halfZ,
        baseY: y,
        topY: y + height,
        axis,
        dir,
      });
    } else if (p.type === 'light') {
      const [x, y, z] = p.position;
      const light = new THREE.PointLight(p.color, p.intensity, p.range);
      light.position.set(x, y, z);
      root.add(light);
      if (p.effect !== 'none') {
        animatedLights.push({
          light,
          baseIntensity: p.intensity,
          effect: p.effect,
          phase: (i * 1.37) % (Math.PI * 2),
        });
      }
    } else if (p.type === 'decoration') {
      const [x, y, z] = p.position;
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: p.color,
          emissive: p.color,
          emissiveIntensity: p.kind === 'ring' ? 1.5 : 0.9,
          roughness: 0.25,
        })
      );

      if (p.kind === 'ring') {
        const s = p.scale || 1;
        const geo = trackGeo(new THREE.TorusGeometry(1.1 * s, 0.05 * s, 12, 48));
        const ring = new THREE.Mesh(geo, mat);
        ring.position.set(x, y, z);
        ring.rotation.x = Math.PI / 2;
        root.add(ring);
        if (p.animated) {
          animatedRings.push({
            mesh: ring,
            baseY: y,
            phase: (i * 1.1) % (Math.PI * 2),
            speed: i % 2 === 0 ? 0.6 : -0.45,
          });
        }
      } else {
        const [w, h, d] = p.size || [1.9, 0.16, 1.9];
        const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y + h / 2, z);
        mesh.rotation.y = THREE.MathUtils.degToRad(p.rotationY || 0);
        root.add(mesh);
        if (p.animated) {
          animatedStrips.push({
            mat,
            baseEmissive: 0.9,
            phase: (i * 0.9) % (Math.PI * 2),
          });
        }
      }
    }
  }

  const primarySpawn = layout.playerSpawns[0] || { position: [-18, 0, 0], yaw: -Math.PI / 2 };

  return {
    layout,
    colliders,
    meshes,
    arenaHalfSize,
    spawnPoint: new THREE.Vector3(
      primarySpawn.position[0],
      primarySpawn.position[1],
      primarySpawn.position[2]
    ),
    spawnYaw: primarySpawn.yaw,
    enemySpawns: layout.enemySpawns,
    dustColor: theme.dustColor,
    pieceCount: layout.pieces.length,
    update(timeSec) {
      for (let i = 0; i < animatedRings.length; i++) {
        const r = animatedRings[i];
        r.mesh.rotation.z = timeSec * r.speed + r.phase;
        r.mesh.position.y = r.baseY + Math.sin(timeSec * 1.5 + r.phase) * 0.15;
      }
      for (let i = 0; i < animatedLights.length; i++) {
        const item = animatedLights[i];
        if (item.effect === 'pulse') {
          item.light.intensity =
            item.baseIntensity * (0.78 + Math.sin(timeSec * 2.2 + item.phase) * 0.22);
        } else if (item.effect === 'blink') {
          item.light.intensity =
            Math.sin(timeSec * 3.0 + item.phase) > 0 ? item.baseIntensity : item.baseIntensity * 0.15;
        } else if (item.effect === 'flicker') {
          const wave = Math.sin(timeSec * 17.0 + item.phase) * Math.sin(timeSec * 29.0);
          item.light.intensity = item.baseIntensity * (wave > 0.35 ? 0.35 : 1.0);
        }
      }
      for (let i = 0; i < animatedStrips.length; i++) {
        const s = animatedStrips[i];
        s.mat.emissiveIntensity =
          s.baseEmissive * (0.75 + Math.sin(timeSec * 4.5 + s.phase) * 0.25);
      }
    },
    dispose() {
      scene.remove(root);
      scene.fog = null;
      scene.background = null;
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
