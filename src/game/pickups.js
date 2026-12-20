import * as THREE from 'three';

const DROP_CHANCE = 0.15;
const MAX_ACTIVE_PICKUPS = 6;
const PICKUP_LIFETIME = 15.0;
const BLINK_LAST_SECONDS = 3.0;
const PICKUP_RADIUS = 1.45;
const HEALTH_AMOUNT = 25;

/**
 * Pickups Manager
 *
 * Enemies have a 15% chance on death to drop a Health (+25 HP) or Ammo
 * (magazine refill) pickup. Pickups bob/rotate, blink in their final 3s,
 * and despawn after 15s.
 */
export function createPickupManager({ scene, player, weaponSystem }) {
  const pickups = [];
  const listeners = new Set();

  // Shared geometries & materials
  const healthBoxGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
  const healthCrossGeo = new THREE.BoxGeometry(0.16, 0.56, 0.52);
  const ammoBoxGeo = new THREE.BoxGeometry(0.55, 0.34, 0.38);

  const healthMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#16a34a',
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  const ammoMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });

  function emitPickup(payload) {
    for (const fn of listeners) fn(payload);
  }

  function removeAt(index) {
    const p = pickups[index];
    scene.remove(p.group);
    pickups.splice(index, 1);
  }

  function tryDropAt(position) {
    if (pickups.length >= MAX_ACTIVE_PICKUPS) return;
    if (Math.random() > DROP_CHANCE) return;

    const type = Math.random() < 0.55 ? 'health' : 'ammo';
    const group = new THREE.Group();

    if (type === 'health') {
      const base = new THREE.Mesh(healthBoxGeo, healthMat);
      const cross = new THREE.Mesh(healthCrossGeo, healthMat);
      group.add(base, cross);
    } else {
      const box = new THREE.Mesh(ammoBoxGeo, ammoMat);
      group.add(box);
    }

    group.position.set(position.x, 0.55, position.z);
    scene.add(group);

    pickups.push({
      type,
      group,
      age: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  return {
    tryDropAt,

    onPickup(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    update(dt) {
      const playerPos = player.getPosition();

      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.age += dt;

        if (p.age >= PICKUP_LIFETIME) {
          removeAt(i);
          continue;
        }

        // Bob and rotate
        p.group.rotation.y += dt * 2.2;
        p.group.position.y = 0.55 + Math.sin(p.age * 3.5 + p.phase) * 0.14;

        // Blink in the last 3 seconds before despawn
        const remaining = PICKUP_LIFETIME - p.age;
        if (remaining <= BLINK_LAST_SECONDS) {
          p.group.visible = Math.floor(p.age * 10) % 2 === 0;
        } else {
          p.group.visible = true;
        }

        // Distance check against player
        const dx = playerPos.x - p.group.position.x;
        const dz = playerPos.z - p.group.position.z;
        if (dx * dx + dz * dz <= PICKUP_RADIUS * PICKUP_RADIUS) {
          if (p.type === 'health') {
            const healed = player.heal(HEALTH_AMOUNT);
            emitPickup({
              type: 'health',
              label: healed > 0 ? `+${healed} HP` : 'HEALTH FULL',
            });
          } else {
            weaponSystem.refillMagazine();
            emitPickup({
              type: 'ammo',
              label: 'MAGAZINE REFILLED',
            });
          }
          removeAt(i);
        }
      }
    },

    dispose() {
      for (let i = pickups.length - 1; i >= 0; i--) {
        removeAt(i);
      }
      healthBoxGeo.dispose();
      healthCrossGeo.dispose();
      ammoBoxGeo.dispose();
      healthMat.dispose();
      ammoMat.dispose();
      listeners.clear();
    },
  };
}
