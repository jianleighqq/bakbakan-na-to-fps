import * as THREE from 'three';

export const ARENA_SIZE = 60;
export const ARENA_HALF_SIZE = ARENA_SIZE / 2;

/**
 * Create a procedural tiled sci-fi floor texture using an offscreen Canvas.
 */
function createFloorTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Base dark metallic slate
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, size, size);

  // Inner tile inset
  ctx.fillStyle = '#0f182b';
  ctx.fillRect(10, 10, size - 20, size - 20);

  // Subtle diagonal micro-grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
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

  // Glowing cyan tile border
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // Corner tech ticks
  ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
  const tick = 16;
  ctx.fillRect(8, 8, tick, 3);
  ctx.fillRect(8, 8, 3, tick);
  ctx.fillRect(size - 8 - tick, size - 11, tick, 3);
  ctx.fillRect(size - 11, size - 8 - tick, 3, tick);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(15, 15);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Create a procedural vertical gradient texture for the dark sci-fi sky.
 */
function createSkyGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0.0, '#02050d');
  gradient.addColorStop(0.45, '#071124');
  gradient.addColorStop(0.75, '#0d223d');
  gradient.addColorStop(1.0, '#060911');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 16, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Build the 60x60 sci-fi arena and add it to the given Three.js scene.
 *
 * @param {THREE.Scene} scene
 * @returns {{
 *   colliders: Array<object>,
 *   meshes: Array<THREE.Mesh>,
 *   arenaHalfSize: number,
 *   spawnPoint: THREE.Vector3,
 *   dispose: () => void
 * }}
 */
export function createArena(scene) {
  const root = new THREE.Group();
  const colliders = [];
  const meshes = [];
  const geometries = [];
  const materials = [];
  const textures = [];

  const trackGeo = (geo) => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = (mat) => {
    materials.push(mat);
    return mat;
  };
  const trackTex = (tex) => {
    textures.push(tex);
    return tex;
  };

  // Atmosphere: gradient sky & moody distance fog
  const skyTexture = trackTex(createSkyGradientTexture());
  scene.background = skyTexture;
  scene.fog = new THREE.Fog('#071020', 22, 68);

  // Lighting
  const hemiLight = new THREE.HemisphereLight('#7dd3fc', '#0b1120', 0.6);
  root.add(hemiLight);

  const dirLight = new THREE.DirectionalLight('#e0f2fe', 1.4);
  dirLight.position.set(18, 32, 16);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 90;
  // Cover the entire 60x60 arena with the shadow frustum
  const shadowExtent = 34;
  dirLight.shadow.camera.left = -shadowExtent;
  dirLight.shadow.camera.right = shadowExtent;
  dirLight.shadow.camera.top = shadowExtent;
  dirLight.shadow.camera.bottom = -shadowExtent;
  dirLight.shadow.bias = -0.0005;
  root.add(dirLight);

  // Colored atmospheric point lights (non-shadow-casting for performance)
  const pointLights = [
    { color: '#38bdf8', intensity: 14, distance: 22, pos: [17, 4.5, 0], base: 14 },
    { color: '#f59e0b', intensity: 12, distance: 20, pos: [-16, 4.0, -14], base: 12 },
    { color: '#a855f7', intensity: 12, distance: 20, pos: [-14, 4.0, 16], base: 12 },
  ];
  const animatedLights = [];
  for (const pl of pointLights) {
    const light = new THREE.PointLight(pl.color, pl.intensity, pl.distance, 1.5);
    light.position.set(...pl.pos);
    root.add(light);
    animatedLights.push({ light, base: pl.base, phase: Math.random() * Math.PI * 2 });
  }

  // Materials
  const floorTex = trackTex(createFloorTexture());
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.78,
      metalness: 0.22,
    })
  );

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#131d33',
      roughness: 0.7,
      metalness: 0.35,
    })
  );

  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.6,
      metalness: 0.4,
    })
  );

  const pillarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.5,
      metalness: 0.55,
    })
  );

  const coverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b2842',
      roughness: 0.55,
      metalness: 0.45,
    })
  );

  const platformMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#162238',
      roughness: 0.65,
      metalness: 0.35,
    })
  );

  const trimCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.85,
      roughness: 0.3,
    })
  );

  // Helper to spawn a solid box mesh and register its AABB collider
  function addBox(x, y, z, w, h, d, mat, { castShadow = true, receiveShadow = true } = {}) {
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    root.add(mesh);
    meshes.push(mesh);

    colliders.push({
      type: 'box',
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });

    return mesh;
  }

  // 1. Floor (60x60)
  const floorGeo = trackGeo(new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE));
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);
  meshes.push(floorMesh);

  // 2. Four Boundary Walls
  const wallHeight = 6;
  const wallThick = 1.5;
  addBox(0, 0, -ARENA_HALF_SIZE - wallThick / 2, ARENA_SIZE + wallThick * 2, wallHeight, wallThick, wallMat);
  addBox(0, 0, ARENA_HALF_SIZE + wallThick / 2, ARENA_SIZE + wallThick * 2, wallHeight, wallThick, wallMat);
  addBox(-ARENA_HALF_SIZE - wallThick / 2, 0, 0, wallThick, wallHeight, ARENA_SIZE, wallMat);
  addBox(ARENA_HALF_SIZE + wallThick / 2, 0, 0, wallThick, wallHeight, ARENA_SIZE, wallMat);

  // 3. Structural Pillars
  const pillarPositions = [
    [-12, -12],
    [12, -16],
    [-12, 12],
    [12, 16],
  ];
  for (const [px, pz] of pillarPositions) {
    addBox(px, 0, pz, 1.8, 6, 1.8, pillarMat);
    // Glowing accent band (non-colliding decorative strip)
    const bandGeo = trackGeo(new THREE.BoxGeometry(1.9, 0.16, 1.9));
    const band = new THREE.Mesh(bandGeo, trimCyanMat);
    band.position.set(px, 3.6, pz);
    root.add(band);
  }

  // 4. Crates (jumpable & standable)
  addBox(-6, 0, -6, 2.2, 1.2, 2.2, crateMat);
  addBox(-8.4, 0, -6, 2.0, 2.0, 2.0, crateMat); // 2-step climb via the 1.2u crate next to it
  addBox(-16, 0, 4, 2.6, 1.3, 2.6, crateMat);
  addBox(-16, 1.3, 4, 1.5, 1.1, 1.5, crateMat); // Stacked crate
  addBox(4, 0, 12, 2.2, 1.2, 2.2, crateMat);
  addBox(6, 0, -13, 2.4, 1.35, 2.4, crateMat);

  // 5. Low Cover Walls
  addBox(0, 0, -9, 6.5, 1.25, 0.8, coverMat);
  addBox(-5, 0, 7, 5.5, 1.25, 0.8, coverMat);
  addBox(8, 0, -9, 0.8, 1.25, 5.0, coverMat);

  // 6. Raised Platform + Sloped Ramp
  // Platform: x in [12, 22], z in [-5, 5], height 2.0
  addBox(17, 0, 0, 10, 2.0, 10, platformMat);

  // Decorative cyan edge rail on platform front
  const railGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.12, 10.02));
  const rail = new THREE.Mesh(railGeo, trimCyanMat);
  rail.position.set(12, 2.02, 0);
  root.add(rail);

  // Ramp: rises from y=0 at x=4 to y=2.0 at x=12, z in [-2.5, 2.5]
  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(8, 0);
  rampShape.lineTo(8, 2.0);
  rampShape.closePath();

  const rampGeo = trackGeo(
    new THREE.ExtrudeGeometry(rampShape, {
      depth: 5,
      bevelEnabled: false,
    })
  );
  rampGeo.translate(4, 0, -2.5);
  const rampMesh = new THREE.Mesh(rampGeo, platformMat);
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  root.add(rampMesh);
  meshes.push(rampMesh);

  colliders.push({
    type: 'ramp',
    minX: 4,
    maxX: 12,
    minZ: -2.5,
    maxZ: 2.5,
    baseY: 0,
    topY: 2.0,
    axis: 'x',
    dir: 1, // Rises as X increases
  });

  // 7. Animated Hologram Rings (cheap emissive polish)
  const holoRingGeo = trackGeo(new THREE.TorusGeometry(2.4, 0.045, 8, 36));
  const holoRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.45,
    })
  );
  const holoRing1 = new THREE.Mesh(holoRingGeo, holoRingMat);
  holoRing1.position.set(17, 5.2, 0);
  root.add(holoRing1);

  const holoRing2 = new THREE.Mesh(holoRingGeo, holoRingMat);
  holoRing2.position.set(0, 7.5, 0);
  holoRing2.scale.setScalar(1.4);
  root.add(holoRing2);

  scene.add(root);

  return {
    colliders,
    meshes,
    arenaHalfSize: ARENA_HALF_SIZE,
    spawnPoint: new THREE.Vector3(-18, 0, 0),
    update(timeSec) {
      holoRing1.rotation.y = timeSec * 0.6;
      holoRing1.rotation.x = Math.sin(timeSec * 0.4) * 0.35;
      holoRing2.rotation.y = -timeSec * 0.4;
      holoRing2.rotation.z = Math.cos(timeSec * 0.3) * 0.25;

      for (let i = 0; i < animatedLights.length; i++) {
        const al = animatedLights[i];
        al.light.intensity = al.base + Math.sin(timeSec * 2.5 + al.phase) * 2.2;
      }
    },
    dispose() {
      scene.remove(root);
      scene.background = null;
      scene.fog = null;

      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of textures) tex.dispose();
    },
  };
}
