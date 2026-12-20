/**
 * Input & Pointer Lock Manager
 *
 * Tracks keyboard state (WASD, Arrow keys, Space, Shift, R) and mouse
 * movement/buttons while the pointer is locked to the game canvas.
 */
export function createInputManager(canvas, { onLockAcquired, onLockLost, onToggleDebug } = {}) {
  const keys = new Set();
  let mouseDX = 0;
  let mouseDY = 0;

  let primaryFireHeld = false;
  let primaryFirePressed = false;
  let adsHeld = false;
  let reloadPressed = false;
  let spawnOnePressed = false;
  let spawnGroupPressed = false;
  let toggleNavDebugPressed = false;

  function clearAllInputs() {
    keys.clear();
    mouseDX = 0;
    mouseDY = 0;
    primaryFireHeld = false;
    primaryFirePressed = false;
    adsHeld = false;
    reloadPressed = false;
    spawnOnePressed = false;
    spawnGroupPressed = false;
    toggleNavDebugPressed = false;
  }

  function onKeyDown(event) {
    if (event.code === 'F3') {
      event.preventDefault();
      if (!event.repeat && onToggleDebug) {
        onToggleDebug();
      }
      return;
    }

    if (event.code === 'KeyR' && !event.repeat) {
      reloadPressed = true;
    } else if (event.code === 'KeyT' && !event.repeat) {
      spawnOnePressed = true;
    } else if (event.code === 'KeyY' && !event.repeat) {
      spawnGroupPressed = true;
    } else if (event.code === 'KeyN' && !event.repeat) {
      toggleNavDebugPressed = true;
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

  function onMouseDown(event) {
    if (document.pointerLockElement !== canvas) return;
    if (event.button === 0) {
      if (!primaryFireHeld) {
        primaryFirePressed = true;
      }
      primaryFireHeld = true;
    } else if (event.button === 2) {
      adsHeld = true;
    }
  }

  function onMouseUp(event) {
    if (event.button === 0) {
      primaryFireHeld = false;
    } else if (event.button === 2) {
      adsHeld = false;
    }
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onPointerLockChange() {
    if (document.pointerLockElement === canvas) {
      if (onLockAcquired) onLockAcquired();
    } else {
      // Clear held keys & buttons so nothing sticks after pressing Esc
      clearAllInputs();
      if (onLockLost) onLockLost();
    }
  }

  function onWindowBlur() {
    clearAllInputs();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  return {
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

    exitPointerLock() {
      if (document.pointerLockElement === canvas && document.exitPointerLock) {
        document.exitPointerLock();
      }
    },

    isPointerLocked() {
      return document.pointerLockElement === canvas;
    },

    resetState() {
      clearAllInputs();
    },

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

    isPrimaryFireHeld() {
      return primaryFireHeld;
    },

    consumePrimaryFirePressed() {
      const pressed = primaryFirePressed;
      primaryFirePressed = false;
      return pressed;
    },

    isAdsHeld() {
      return adsHeld;
    },

    consumeReloadPressed() {
      const pressed = reloadPressed;
      reloadPressed = false;
      return pressed;
    },

    consumeSpawnOnePressed() {
      const pressed = spawnOnePressed;
      spawnOnePressed = false;
      return pressed;
    },

    consumeSpawnGroupPressed() {
      const pressed = spawnGroupPressed;
      spawnGroupPressed = false;
      return pressed;
    },

    consumeToggleNavDebugPressed() {
      const pressed = toggleNavDebugPressed;
      toggleNavDebugPressed = false;
      return pressed;
    },

    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    },
  };
}
