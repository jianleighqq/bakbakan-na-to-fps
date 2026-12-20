import * as THREE from 'three';
import { moveAndCollide } from './collision.js';

const EYE_HEIGHT = 1.7;
const PLAYER_HEIGHT = 1.85;
const PLAYER_RADIUS = 0.4;
const MOUSE_SENSITIVITY = 0.0022;

const WALK_SPEED = 7.5;
const SPRINT_SPEED = 11.5;
const GROUND_ACCEL = 52;
const AIR_ACCEL = 16;
const GROUND_FRICTION = 10;
const JUMP_VELOCITY = 7.2;
const GRAVITY = 20;

const MAX_PITCH = THREE.MathUtils.degToRad(89);

/**
 * First-Person Player Controller
 *
 * Manages yaw/pitch look, WASD + sprint + jump physics, and delegates
 * AABB/ramp collision resolution to `moveAndCollide`.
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
  let grounded = false;

  function syncCamera() {
    camera.position.set(position.x, position.y + EYE_HEIGHT, position.z);
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  }

  return {
    /**
     * Place the player at a spawn point and reset velocity/look.
     * @param {THREE.Vector3} spawnPoint
     * @param {number} [initialYaw]
     */
    reset(spawnPoint, initialYaw = -Math.PI / 2) {
      position.copy(spawnPoint);
      velocity.set(0, 0, 0);
      yaw = initialYaw;
      pitch = 0;
      grounded = false;
      syncCamera();
    },

    /**
     * Advance player look, movement, gravity, and collisions for one frame.
     * @param {number} dt - Clamped delta time in seconds
     * @param {object} input - Input manager from src/input.js
     * @param {object} arena - Arena object with colliders & arenaHalfSize
     */
    update(dt, input, arena) {
      // 1. Mouse look (yaw on body, pitch on camera clamped to +/-89 deg)
      const { dx, dy } = input.consumeMouseDelta();
      yaw -= dx * MOUSE_SENSITIVITY;
      pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch - dy * MOUSE_SENSITIVITY));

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

      // Sprint only allowed while actively moving forward
      const isSprinting = input.isSprint() && forwardInput > 0;
      const targetSpeed = isSprinting ? SPRINT_SPEED : WALK_SPEED;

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
      }

      velocity.y -= GRAVITY * dt;

      // 5. Move and resolve collisions
      const result = moveAndCollide(position, velocity, dt, {
        radius: PLAYER_RADIUS,
        height: PLAYER_HEIGHT,
        colliders: arena.colliders,
        arenaHalfSize: arena.arenaHalfSize,
      });
      grounded = result.grounded;

      syncCamera();
    },

    getPosition() {
      return position.clone();
    },

    getCamera() {
      return camera;
    },

    getVelocity() {
      return velocity.clone();
    },

    isGrounded() {
      return grounded;
    },
  };
}
