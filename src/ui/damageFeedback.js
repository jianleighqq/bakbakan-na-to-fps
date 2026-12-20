/**
 * Player Damage Feedback UI
 *
 * Renders a brief red vignette flash on hit and a directional edge indicator
 * pointing toward the damage source.
 */
export function createDamageFeedbackUI() {
  const vignetteEl = document.getElementById('damage-vignette');
  const dirEl = document.getElementById('damage-direction');

  let vignetteTimer = 0;
  let dirTimer = 0;

  return {
    triggerHit(playerPos, playerYaw, sourcePosition) {
      vignetteTimer = 0.45;
      vignetteEl.style.opacity = '0.85';

      if (sourcePosition) {
        const dx = sourcePosition.x - playerPos.x;
        const dz = sourcePosition.z - playerPos.z;
        const worldAngle = Math.atan2(dx, dz);
        const forwardAngle = playerYaw + Math.PI;
        const rel = worldAngle - forwardAngle;
        const dirAngleDeg = (-rel * 180) / Math.PI;
        dirTimer = 0.75;
        dirEl.style.transform = `translate(-50%, -50%) rotate(${dirAngleDeg}deg)`;
        dirEl.style.opacity = '0.9';
      }
    },

    reset() {
      vignetteTimer = 0;
      dirTimer = 0;
      vignetteEl.style.opacity = '0';
      dirEl.style.opacity = '0';
    },

    update(dt) {
      if (vignetteTimer > 0) {
        vignetteTimer = Math.max(0, vignetteTimer - dt);
        vignetteEl.style.opacity = String((vignetteTimer / 0.45) * 0.85);
      }

      if (dirTimer > 0) {
        dirTimer = Math.max(0, dirTimer - dt);
        dirEl.style.opacity = String((dirTimer / 0.75) * 0.9);
      }
    },
  };
}
