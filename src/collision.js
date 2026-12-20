/**
 * AABB & Ramp Collision Solver
 *
 * Resolves player movement per axis (X, then Z, then Y) against solid box
 * colliders so the player slides smoothly along walls, stands on crates and
 * platforms, and walks up sloped ramps without snagging.
 */

const SURFACE_EPSILON = 0.05;
const RAMP_SNAP_TOLERANCE = 0.55;

/**
 * Check horizontal (XZ) overlap between the player's AABB and a collider.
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
 * Check vertical (Y) overlap between the player and a box, inset slightly at
 * the feet so standing on top of a surface doesn't trigger horizontal push-out.
 */
function overlapsY(py, height, box) {
  return py + height > box.minY + SURFACE_EPSILON && py + SURFACE_EPSILON < box.maxY;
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
 * Move and resolve player position & velocity against arena colliders.
 *
 * @param {import('three').Vector3} position - Player feet position (mutated)
 * @param {import('three').Vector3} velocity - Player velocity (mutated)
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

  // 1. Resolve X axis
  position.x += velocity.x * dt;
  for (const col of colliders) {
    if (col.type === 'ramp') {
      // Allow walking onto the ramp from its low/high ends; block side-clipping if below surface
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

    if (overlapsXZ(position.x, position.z, radius, col) && overlapsY(position.y, height, col)) {
      if (velocity.x > 0) {
        position.x = col.minX - radius;
      } else if (velocity.x < 0) {
        position.x = col.maxX + radius;
      }
      velocity.x = 0;
    }
  }

  // 2. Resolve Z axis
  position.z += velocity.z * dt;
  for (const col of colliders) {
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

    if (overlapsXZ(position.x, position.z, radius, col) && overlapsY(position.y, height, col)) {
      if (velocity.z > 0) {
        position.z = col.minZ - radius;
      } else if (velocity.z < 0) {
        position.z = col.maxZ + radius;
      }
      velocity.z = 0;
    }
  }

  // 3. Resolve Y axis (gravity, floor, crates, platforms)
  position.y += velocity.y * dt;

  for (const col of colliders) {
    if (col.type === 'ramp') continue;
    if (!overlapsXZ(position.x, position.z, radius, col)) continue;

    if (position.y < col.maxY && position.y + height > col.minY) {
      if (velocity.y <= 0) {
        // Landing on top of crate or platform
        position.y = col.maxY;
        velocity.y = 0;
        grounded = true;
      } else if (velocity.y > 0) {
        // Hitting underside of an obstacle
        position.y = col.minY - height;
        velocity.y = 0;
      }
    }
  }

  // 4. Resolve sloped ramps
  for (const col of colliders) {
    if (col.type !== 'ramp') continue;
    if (!overlapsXZ(position.x, position.z, radius, col)) continue;

    const rampY = getRampSurfaceY(position.x, position.z, col);
    if (position.y <= rampY + 0.12 && position.y >= rampY - RAMP_SNAP_TOLERANCE && velocity.y <= 0) {
      position.y = rampY;
      velocity.y = 0;
      grounded = true;
    }
  }

  // 5. Ground plane & arena boundary clamp
  if (position.y <= 0) {
    position.y = 0;
    velocity.y = 0;
    grounded = true;
  }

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
