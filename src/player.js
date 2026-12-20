import * as THREE from 'three';
import { moveAndCollide } from './collision.js';
import { settingsStore } from './settings/settingsStore.js';

const EYE_HEIGHT = 1.7;
const PLAYER_HEIGHT = 1.85;
const PLAYER_RADIUS = 0.4;
const BASE_MOUSE_SENSITIVITY = 0.0022;

const WALK_SPEED = 7.5;
const SPRINT_SPEED = 11.5;
const ADS_SPEED_MULTIPLIER = 0.6;
const GROUND_ACCEL = 52;
const AIR_ACCEL = 16;
const GROUND_FRICTION = 10;
const JUMP_VELOCITY = 9.0; // Apex = 9.0^2 / (2 * 20) = 2.025 units (>= 1.5x 1.35u crates)
const GRAVITY = 20;

const RECOIL_RECOVERY_RATE = 10;
const MAX_RECOIL_PITCH = 0.22;
const MAX_RECOIL_YAW = 0.08;
const MAX_PITCH = THREE.MathUtils.degToRad(89);

export const MAX_HEALTH = 100;
const REGEN_DELAY = 5.0; // seconds after last damage before slow regen starts
const REGEN_RATE = 6.0; // HP per second

/**
 * First-Person Player Controller
 *
 * Reads sensitivity, invertY, and screen shake from `settingsStore`.
 * Manages look, recoil, landing camera dip, footsteps, health/regen, and collisions.
 */
export function createPlayerController(camera) {
  camera.rotation.order = 'YXZ';

  const position = new THREE.Vector3(0, 0, 0);
  const velocity = new THREE.Vector3(0, 0, 0);
  const moveDir = new THREE.Vector3();
  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();

  let yaw = -Math.PI / 2; // Facing +X toward the center of the arena from spawn
  let pitch = 0;
  let recoilPitch = 0;
  let recoilYaw = 0;
  let shakeIntensity = 0;
  let landingDip = 0;
  let grounded = false;
  let sprinting = false;
  let stepDistance = 0;

  // Health state
  let health = MAX_HEALTH;
  let timeSinceDamage = REGEN_DELAY;
  let dead = false;

  const damageListeners = new Set();
  const deathListeners = new Set();
  const footstepListeners = new Set();
  const jumpListeners = new Set();
  const landListeners = new Set();

  function syncCamera() {
    const shakeScale = settingsStore.getShakeScale();
    const s = shakeIntensity * shakeScale;
    const shakeX = s > 0 ? (Math.random() - 0.5) * s : 0;
    const shakeY = s > 0 ? (Math.random() - 0.5) * s : 0;

    camera.position.set(position.x, position.y + EYE_HEIGHT + landingDip, position.z);
    camera.rotation.y = yaw + recoilYaw + shakeY;
    camera.rotation.x = THREE.MathUtils.clamp(
      pitch + recoilPitch + shakeX,
      -MAX_PITCH,
      MAX_PITCH
    );
  }

  return {
    reset(spawnPoint, initialYaw = -Math.PI / 2) {
      position.copy(spawnPoint);
      velocity.set(0, 0, 0);
      yaw = initialYaw;
      pitch = 0;
      recoilPitch = 0;
      recoilYaw = 0;
      shakeIntensity = 0;
      landingDip = 0;
      grounded = false;
      sprinting = false;
      stepDistance = 0;
      health = MAX_HEALTH;
      timeSinceDamage = REGEN_DELAY;
      dead = false;
      syncCamera();
    },

    addRecoil(pitchKick, yawKick) {
      recoilPitch = Math.min(MAX_RECOIL_PITCH, recoilPitch + pitchKick);
      recoilYaw = THREE.MathUtils.clamp(recoilYaw + yawKick, -MAX_RECOIL_YAW, MAX_RECOIL_YAW);
    },

    addShake(amount) {
      shakeIntensity = Math.min(0.07, shakeIntensity + amount);
    },

    takeDamage(amount, sourcePosition = null) {
      if (dead || amount <= 0) return;

      health = Math.max(0, health - amount);
      timeSinceDamage = 0;
      shakeIntensity = Math.min(0.07, shakeIntensity + 0.032);

      for (const fn of damageListeners) {
        fn({
          amount,
          health,
          maxHealth: MAX_HEALTH,
          sourcePosition,
        });
      }

      if (health <= 0 && !dead) {
        dead = true;
        for (const fn of deathListeners) {
          fn();
        }
      }
    },

    heal(amount) {
      if (dead || amount <= 0) return 0;
      const before = health;
      health = Math.min(MAX_HEALTH, health + amount);
      return Math.round(health - before);
    },

    onDamage(handler) {
      damageListeners.add(handler);
      return () => damageListeners.delete(handler);
    },
    onPlayerDeath(handler) {
      deathListeners.add(handler);
      return () => deathListeners.delete(handler);
    },
    onFootstep(handler) {
      footstepListeners.add(handler);
      return () => footstepListeners.delete(handler);
    },
    onJump(handler) {
      jumpListeners.add(handler);
      return () => jumpListeners.delete(handler);
    },
    onLand(handler) {
      landListeners.add(handler);
      return () => landListeners.delete(handler);
    },

    update(dt, input, arena, { isAds = false, isScoped = false, moveSpeedMultiplier = 1 } = {}) {
      if (dead) return;

      const settings = settingsStore.get();

      // Health regeneration after REGEN_DELAY seconds without taking damage
      timeSinceDamage += dt;
      if (timeSinceDamage >= REGEN_DELAY && health < MAX_HEALTH) {
        health = Math.min(MAX_HEALTH, health + REGEN_RATE * dt);
      }

      // Decay hit/weapon screen-shake and landing camera dip
      shakeIntensity = Math.max(0, shakeIntensity - dt * 0.18);
      landingDip *= Math.exp(-14 * dt);

      // 1. Mouse look (reads sensitivity, ADS multiplier, and invertY from settingsStore)
      const { dx, dy } = input.consumeMouseDelta();
      const adsMult = isScoped ? settings.adsSensitivity * 0.55 : isAds ? settings.adsSensitivity : 1;
      const sens = BASE_MOUSE_SENSITIVITY * settings.mouseSensitivity * adsMult;
      const ySign = settings.invertY ? -1 : 1;

      yaw -= dx * sens;
      pitch = THREE.MathUtils.clamp(pitch - dy * sens * ySign, -MAX_PITCH, MAX_PITCH);

      const decay = Math.exp(-RECOIL_RECOVERY_RATE * dt);
      recoilPitch *= decay;
      recoilYaw *= decay;

      // 2. Movement input relative to facing yaw
      const forwardInput = (input.isForward() ? 1 : 0) - (input.isBackward() ? 1 : 0);
      const strafeInput = (input.isRight() ? 1 : 0) - (input.isLeft() ? 1 : 0);

      forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw));

      moveDir.set(0, 0, 0);
      moveDir.addScaledVector(forwardVec, forwardInput);
      moveDir.addScaledVector(rightVec, strafeInput);

      if (moveDir.lengthSq() > 0) {
        moveDir.normalize();
      }

      // Sprint only allowed while actively moving forward and not aiming down sights
      sprinting = input.isSprint() && forwardInput > 0 && !isAds;
      let targetSpeed = (sprinting ? SPRINT_SPEED : WALK_SPEED) * moveSpeedMultiplier;
      if (isAds) {
        targetSpeed *= ADS_SPEED_MULTIPLIER;
      }

      // 3. Apply friction & acceleration on XZ plane
      if (grounded) {
        const drop = GROUND_FRICTION * dt;
        const scale = Math.max(0, 1 - drop);
        velocity.x *= scale;
        velocity.z *= scale;
      }

      const accel = grounded ? GROUND_ACCEL : AIR_ACCEL;
      const targetVx = moveDir.x * targetSpeed;
      const targetVz = moveDir.z * targetSpeed;

      velocity.x += (targetVx - velocity.x) * Math.min(1, (accel * dt) / targetSpeed);
      velocity.z += (targetVz - velocity.z) * Math.min(1, (accel * dt) / targetSpeed);

      // 4. Jump & gravity
      if (input.isJump() && grounded) {
        velocity.y = JUMP_VELOCITY;
        grounded = false;
        for (const fn of jumpListeners) fn();
      }

      const prevVelY = velocity.y;
      const wasGrounded = grounded;
      velocity.y -= GRAVITY * dt;

      // 5. Move and resolve collisions
      const result = moveAndCollide(position, velocity, dt, {
        radius: PLAYER_RADIUS,
        height: PLAYER_HEIGHT,
        colliders: arena.colliders,
        arenaHalfSize: arena.arenaHalfSize,
      });
      grounded = result.grounded;

      // Landing camera dip & thud
      if (!wasGrounded && grounded && prevVelY < -3.0) {
        landingDip = Math.max(-0.16, prevVelY * 0.012);
        for (const fn of landListeners) fn();
      }

      // Footsteps synced to walking/sprinting distance
      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      if (grounded && horizSpeed > 1.2) {
        stepDistance += horizSpeed * dt;
        const stride = sprinting ? 2.4 : 2.1;
        if (stepDistance >= stride) {
          stepDistance = 0;
          for (const fn of footstepListeners) fn(sprinting);
        }
      } else {
        stepDistance = 0;
      }

      syncCamera();
    },

    getPosition: () => position.clone(),
    getCamera: () => camera,
    getVelocity: () => velocity.clone(),
    getYaw: () => yaw,
    isGrounded: () => grounded,
    isSprinting: () => sprinting,
    getHealth: () => health,
    getMaxHealth: () => MAX_HEALTH,
    isDead: () => dead,
  };
}
