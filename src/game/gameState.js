/**
 * Central Game State Machine
 *
 * Owns the current lifecycle state (MENU, COUNTDOWN, PLAYING, PAUSED, GAME_OVER)
 * and notifies subscribers on every transition via `onStateChange(from, to)`.
 */
export const GAME_STATES = {
  MENU: 'MENU',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  GAME_OVER: 'GAME_OVER',
};

export function createGameState(initialWeapon) {
  let current = GAME_STATES.MENU;
  let selectedWeapon = initialWeapon;
  const listeners = new Set();

  return {
    getState: () => current,
    is: (state) => current === state,

    setState(next) {
      if (current === next) return;
      const prev = current;
      current = next;
      for (const fn of listeners) {
        fn(prev, next);
      }
    },

    onStateChange(handler) {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },

    getSelectedWeapon: () => selectedWeapon,
    setSelectedWeapon(weapon) {
      selectedWeapon = weapon;
    },
  };
}
