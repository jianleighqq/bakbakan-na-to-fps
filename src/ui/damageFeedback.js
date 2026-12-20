/**
 * Player Damage & Death Feedback UI
 *
 * Renders a brief red vignette flash on hit, a directional edge indicator
 * pointing toward the damage source, and a "YOU DIED" overlay on death.
 */
export function createDamageFeedbackUI({ onBackToMenu }) {
  const vignetteEl = document.getElementById('damage-vignette');
  const dirEl = document.getElementById('damage-direction');
  const deathOverlayEl = document.getElementById('death-overlay');
  const deathMenuBtn = document.getElementById('death-menu-btn');

  let vignetteTimer = 0;
  let dirTimer = 0;
  let dirAngleDeg = 0;

  deathMenuBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (onBackToMenu) onBackToMenu();
  });

  return {
    triggerHit(playerPos, playerYaw, sourcePosition) {
      vignetteTimer = 0.45;
      vignetteEl.style.opacity = '0.85';

      if (sourcePosition) {
        const dx = sourcePosition.x - playerPos.x;
        const dz = sourcePosition.z - playerPos.z;
        // Angle from player's forward vector (-sin(yaw), -cos(yaw)) to source
        const worldAngle = Math.atan2(dx, dz);
        const forwardAngle = playerYaw + Math.PI;
        const rel = worldAngle - forwardAngle;
        dirAngleDeg = (-rel * 180) / Math.PI;
        dirTimer = 0.75;
        dirEl.style.transform = `translate(-50%, -50%) rotate(${dirAngleDeg}deg)`;
        dirEl.style.opacity = '0.9';
      }
    },

    showDeath() {
      deathOverlayEl.classList.remove('hidden');
    },

    hideDeath() {
      deathOverlayEl.classList.add('hidden');
    },

    reset() {
      vignetteTimer = 0;
      dirTimer = 0;
      vignetteEl.style.opacity = '0';
      dirEl.style.opacity = '0';
      deathOverlayEl.classList.add('hidden');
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
