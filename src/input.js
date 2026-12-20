/**
 * Input & Pointer Lock Manager
 *
 * Tracks keyboard state (WASD, Arrow keys, Space, Shift) and accumulated
 * mouse movement while the pointer is locked to the game canvas.
 */
export function createInputManager(canvas, { onLockAcquired, onLockLost, onToggleDebug } = {}) {
  const keys = new Set();
  let mouseDX = 0;
  let mouseDY = 0;

  function onKeyDown(event) {
    if (event.code === 'F3') {
      event.preventDefault();
      if (!event.repeat && onToggleDebug) {
        onToggleDebug();
      }
      return;
    }

    keys.add(event.code);
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseMove(event) {
    if (document.pointerLockElement !== canvas) return;
    mouseDX += event.movementX || 0;
    mouseDY += event.movementY || 0;
  }

  function onPointerLockChange() {
    if (document.pointerLockElement === canvas) {
      if (onLockAcquired) onLockAcquired();
    } else {
      // Clear held keys so movement never sticks after pressing Esc
      keys.clear();
      mouseDX = 0;
      mouseDY = 0;
      if (onLockLost) onLockLost();
    }
  }

  function onWindowBlur() {
    keys.clear();
    mouseDX = 0;
    mouseDY = 0;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  return {
    /**
     * Request pointer lock on the canvas.
     */
    requestPointerLock() {
      if (!canvas.requestPointerLock) return;
      try {
        const promise = canvas.requestPointerLock();
        if (promise && typeof promise.catch === 'function') {
          promise.catch(() => {});
        }
      } catch {
        // Ignore errors if browser blocks pointer lock without user gesture
      }
    },

    /**
     * Release pointer lock if currently active.
     */
    exitPointerLock() {
      if (document.pointerLockElement === canvas && document.exitPointerLock) {
        document.exitPointerLock();
      }
    },

    isPointerLocked() {
      return document.pointerLockElement === canvas;
    },

    /**
     * Clear any held keys and pending mouse deltas.
     */
    resetState() {
      keys.clear();
      mouseDX = 0;
      mouseDY = 0;
    },

    /**
     * Read and reset accumulated mouse movement since the last frame.
     * @returns {{ dx: number, dy: number }}
     */
    consumeMouseDelta() {
      const delta = { dx: mouseDX, dy: mouseDY };
      mouseDX = 0;
      mouseDY = 0;
      return delta;
    },

    isForward() {
      return keys.has('KeyW') || keys.has('ArrowUp');
    },

    isBackward() {
      return keys.has('KeyS') || keys.has('ArrowDown');
    },

    isLeft() {
      return keys.has('KeyA') || keys.has('ArrowLeft');
    },

    isRight() {
      return keys.has('KeyD') || keys.has('ArrowRight');
    },

    isJump() {
      return keys.has('Space');
    },

    isSprint() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },

    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    },
  };
}
