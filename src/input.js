import { settingsStore } from './settings/settingsStore.js';

/**
 * Input & Pointer Lock Manager
 *
 * Tracks keyboard state (WASD, Arrow keys, Space, Shift, R, Q, E, 1-3)
 * and mouse movement/buttons/wheel while pointer is locked.
 */
export function createInputManager(canvas, { onLockAcquired, onLockLost, onToggleDebug } = {}) {
  const keys = new Set();
  let mouseDX = 0;
  let mouseDY = 0;

  let primaryFireHeld = false;
  let primaryFirePressed = false;
  let adsHeld = false;
  let secondaryFirePressed = false;
  let reloadPressed = false;
  let spawnOnePressed = false;
  let spawnGroupPressed = false;
  let toggleNavDebugPressed = false;
  let prevSlotPressed = false;
  let nextSlotPressed = false;
  let directSlotPressed = 0;

  function clearAllInputs() {
    keys.clear();
    mouseDX = 0;
    mouseDY = 0;
    primaryFireHeld = false;
    primaryFirePressed = false;
    adsHeld = false;
    secondaryFirePressed = false;
    reloadPressed = false;
    spawnOnePressed = false;
    spawnGroupPressed = false;
    toggleNavDebugPressed = false;
    prevSlotPressed = false;
    nextSlotPressed = false;
    directSlotPressed = 0;
  }

  function onKeyDown(event) {
    if (event.code === 'F3') {
      event.preventDefault();
      if (!event.repeat && onToggleDebug) {
        onToggleDebug();
      }
      return;
    }

    if (!event.repeat) {
      if (event.code === 'KeyR') reloadPressed = true;
      else if (event.code === 'KeyT') spawnOnePressed = true;
      else if (event.code === 'KeyY') spawnGroupPressed = true;
      else if (event.code === 'KeyN') toggleNavDebugPressed = true;
      else if (event.code === 'KeyQ') prevSlotPressed = true;
      else if (event.code === 'KeyE') nextSlotPressed = true;
      else if (event.code === 'Digit1') directSlotPressed = 1;
      else if (event.code === 'Digit2') directSlotPressed = 2;
      else if (event.code === 'Digit3') directSlotPressed = 3;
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
      if (!adsHeld) {
        secondaryFirePressed = true;
      }
      adsHeld = true;
    }
  }

  function onWheel(event) {
    if (document.pointerLockElement !== canvas) return;
    if (!settingsStore.get().scrollSwitchWeapons) return;
    if (event.deltaY > 0) nextSlotPressed = true;
    else if (event.deltaY < 0) prevSlotPressed = true;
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
  window.addEventListener('wheel', onWheel, { passive: true });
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

    consumeSecondaryFirePressed() {
      const pressed = secondaryFirePressed;
      secondaryFirePressed = false;
      return pressed;
    },

    consumePrevSlotPressed() {
      const pressed = prevSlotPressed;
      prevSlotPressed = false;
      return pressed;
    },

    consumeNextSlotPressed() {
      const pressed = nextSlotPressed;
      nextSlotPressed = false;
      return pressed;
    },

    consumeDirectSlotPressed() {
      const slot = directSlotPressed;
      directSlotPressed = 0;
      return slot;
    },

    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    },
  };
}
