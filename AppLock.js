// Re-lock rule for returning from the background (pure, testable).

export const RELOCK_AFTER_MS = 30000;

/**
 * Should the PIN be required again after the app was in the background?
 *
 * Uses both clocks so neither alone can be used to skip the lock:
 * - wall clock (keeps counting during deep sleep, but the user can change it)
 * - monotonic clock (cannot be changed, but may pause during deep sleep)
 * A wall clock that moved backwards is treated as suspicious and locks.
 */
export function shouldRelock({ hiddenAtWall, hiddenAtMono, nowWall, nowMono, graceMs = RELOCK_AFTER_MS }) {
  if (!Number.isFinite(hiddenAtWall) || !Number.isFinite(nowWall)) return false;
  const wallElapsed = nowWall - hiddenAtWall;
  if (wallElapsed < 0) return true;
  const monoElapsed = Number.isFinite(hiddenAtMono) && Number.isFinite(nowMono) ? nowMono - hiddenAtMono : 0;
  return wallElapsed >= graceMs || monoElapsed >= graceMs;
}
