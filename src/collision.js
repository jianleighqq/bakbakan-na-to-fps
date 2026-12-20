/**
 * AABB & Ramp Collision Solver
 *
 * Resolves Y first (using prevY to distinguish landings from ceilings), then
 * resolves X and Z with step-up tolerance and airborne ledge assist so the
 * player can climb onto crates/platforms and walk smoothly up ramps.
 */

const SURFACE_EPSILON = 0.05;
const GROUND_EPSILON = 0.05;
const RAMP_SNAP_TOLERANCE = 0.55;

export const STEP_HEIGHT = 0.5;
export const LEDGE_ASSIST_HEIGHT = 0.3;

/**
 * Check horizontal (XZ) overlap between an AABB and a collider.
 */
function overlapsXZ(px, pz, radius, box) {
  return (
    px + radius > box.minX &&
    px - radius < box.maxX &&
    pz + radius > box.minZ &&
    pz - radius < box.maxZ
  );
}

/**
 * Check if an entity is meaningfully below the top of a box (wall contact).
 */
function overlapsWallY(py, height, box) {
  return py + height > box.minY + SURFACE_EPSILON && py < box.maxY - SURFACE_EPSILON;
}

/**
 * Verify there is headroom and no blocking box at a candidate step-up position.
 */
export function hasHeadroom(px, py, pz, radius, height, colliders, ignoreBox) {
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col === ignoreBox || col.type === 'ramp') continue;
    if (
      overlapsXZ(px, pz, radius, col) &&
      py + height > col.minY + SURFACE_EPSILON &&
      py + SURFACE_EPSILON < col.maxY
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Compute the interpolated surface height of a ramp at (px, pz).
 */
function getRampSurfaceY(px, pz, ramp) {
  let t = 0;
  if (ramp.axis === 'x') {
    const span = ramp.maxX - ramp.minX;
    t = span > 0 ? (px - ramp.minX) / span : 0;
  } else {
    const span = ramp.maxZ - ramp.minZ;
    t = span > 0 ? (pz - ramp.minZ) / span : 0;
  }

  t = Math.max(0, Math.min(1, t));
  if (ramp.dir < 0) t = 1 - t;
  return ramp.baseY + t * (ramp.topY - ramp.baseY);
}

/**
 * Move and resolve position & velocity against arena colliders.
 *
 * @param {import('three').Vector3} position - Feet position (mutated)
 * @param {import('three').Vector3} velocity - Velocity (mutated)
 * @param {number} dt - Clamped frame delta in seconds
 * @param {object} options
 * @param {number} options.radius
 * @param {number} options.height
 * @param {Array<object>} options.colliders
 * @param {number} options.arenaHalfSize
 * @returns {{ grounded: boolean }}
 */
export function moveAndCollide(position, velocity, dt, {
  radius,
  height,
  colliders,
  arenaHalfSize,
}) {
  let grounded = false;
  const prevY = position.y;

  // =========================================================================
  // 1. Resolve Y axis first (gravity, floor, crates, platforms, ramps)
  // =========================================================================
  position.y += velocity.y * dt;

  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') continue;
    if (!overlapsXZ(position.x, position.z, radius, col)) continue;

    // Landing on top of an obstacle if we were at or above its top on the previous frame
    if (
      prevY >= col.maxY - GROUND_EPSILON &&
      position.y <= col.maxY + GROUND_EPSILON &&
      velocity.y <= 0
    ) {
      position.y = col.maxY;
      velocity.y = 0;
      grounded = true;
    } else if (
      prevY + height <= col.minY + GROUND_EPSILON &&
      position.y + height > col.minY &&
      velocity.y > 0
    ) {
      // Hitting underside of an obstacle
      position.y = col.minY - height;
      velocity.y = 0;
    }
  }

  // Sloped ramps
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type !== 'ramp') continue;
    if (!overlapsXZ(position.x, position.z, radius, col)) continue;

    const rampY = getRampSurfaceY(position.x, position.z, col);
    if (position.y <= rampY + 0.12 && position.y >= rampY - RAMP_SNAP_TOLERANCE && velocity.y <= 0) {
      position.y = rampY;
      velocity.y = 0;
      grounded = true;
    }
  }

  // Ground plane
  if (position.y <= GROUND_EPSILON && velocity.y <= 0 && position.y >= -0.5) {
    if (position.y <= 0) {
      position.y = 0;
      velocity.y = 0;
    }
    grounded = true;
  }

  // =========================================================================
  // 2. Resolve X axis (with step-up and airborne ledge assist)
  // =========================================================================
  position.x += velocity.x * dt;
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') {
      if (overlapsXZ(position.x, position.z, radius, col)) {
        const rampY = getRampSurfaceY(position.x, position.z, col);
        if (position.y < rampY - RAMP_SNAP_TOLERANCE && position.y + height > col.baseY) {
          if (velocity.x > 0) position.x = col.minX - radius;
          else if (velocity.x < 0) position.x = col.maxX + radius;
          velocity.x = 0;
        }
      }
      continue;
    }

    if (overlapsXZ(position.x, position.z, radius, col) && overlapsWallY(position.y, height, col)) {
      const stepNeeded = col.maxY - position.y;
      const canStep =
        stepNeeded > 0 &&
        stepNeeded <= STEP_HEIGHT &&
        hasHeadroom(position.x, col.maxY, position.z, radius, height, colliders, col);
      const canLedgeAssist =
        !grounded &&
        velocity.y > -2.5 &&
        stepNeeded > 0 &&
        stepNeeded <= LEDGE_ASSIST_HEIGHT &&
        hasHeadroom(position.x, col.maxY, position.z, radius, height, colliders, col);

      if (canStep || canLedgeAssist) {
        position.y = col.maxY;
        if (velocity.y < 0) velocity.y = 0;
        grounded = true;
        continue;
      }

      if (velocity.x > 0) {
        position.x = col.minX - radius;
      } else if (velocity.x < 0) {
        position.x = col.maxX + radius;
      }
      velocity.x = 0;
    }
  }

  // =========================================================================
  // 3. Resolve Z axis (with step-up and airborne ledge assist)
  // =========================================================================
  position.z += velocity.z * dt;
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') {
      if (overlapsXZ(position.x, position.z, radius, col)) {
        const rampY = getRampSurfaceY(position.x, position.z, col);
        if (position.y < rampY - RAMP_SNAP_TOLERANCE && position.y + height > col.baseY) {
          if (velocity.z > 0) position.z = col.minZ - radius;
          else if (velocity.z < 0) position.z = col.maxZ + radius;
          velocity.z = 0;
        }
      }
      continue;
    }

    if (overlapsXZ(position.x, position.z, radius, col) && overlapsWallY(position.y, height, col)) {
      const stepNeeded = col.maxY - position.y;
      const canStep =
        stepNeeded > 0 &&
        stepNeeded <= STEP_HEIGHT &&
        hasHeadroom(position.x, col.maxY, position.z, radius, height, colliders, col);
      const canLedgeAssist =
        !grounded &&
        velocity.y > -2.5 &&
        stepNeeded > 0 &&
        stepNeeded <= LEDGE_ASSIST_HEIGHT &&
        hasHeadroom(position.x, col.maxY, position.z, radius, height, colliders, col);

      if (canStep || canLedgeAssist) {
        position.y = col.maxY;
        if (velocity.y < 0) velocity.y = 0;
        grounded = true;
        continue;
      }

      if (velocity.z > 0) {
        position.z = col.minZ - radius;
      } else if (velocity.z < 0) {
        position.z = col.maxZ + radius;
      }
      velocity.z = 0;
    }
  }

  // =========================================================================
  // 4. Re-check ramp & top-surface ground state after XZ movement
  // =========================================================================
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.type === 'ramp') {
      if (overlapsXZ(position.x, position.z, radius, col)) {
        const rampY = getRampSurfaceY(position.x, position.z, col);
        if (position.y <= rampY + 0.12 && position.y >= rampY - RAMP_SNAP_TOLERANCE && velocity.y <= 0) {
          position.y = rampY;
          velocity.y = 0;
          grounded = true;
        }
      }
      continue;
    }

    if (
      overlapsXZ(position.x, position.z, radius, col) &&
      Math.abs(position.y - col.maxY) <= GROUND_EPSILON &&
      velocity.y <= 0
    ) {
      position.y = col.maxY;
      velocity.y = 0;
      grounded = true;
    }
  }

  // =========================================================================
  // 5. Arena boundary clamp
  // =========================================================================
  const limit = arenaHalfSize - radius;
  if (position.x < -limit) {
    position.x = -limit;
    velocity.x = 0;
  } else if (position.x > limit) {
    position.x = limit;
    velocity.x = 0;
  }

  if (position.z < -limit) {
    position.z = -limit;
    velocity.z = 0;
  } else if (position.z > limit) {
    position.z = limit;
    velocity.z = 0;
  }

  return { grounded };
}
