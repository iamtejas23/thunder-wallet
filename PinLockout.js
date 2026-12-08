// Persistent, progressive PIN lockout (pure logic + injected storage).
//
// The failed-attempt counter is stored in SecureStore under its own key, so it
// survives app restarts. It never touches the PIN itself and never deletes data:
// failed attempts only ever delay the next try.

export const LOCKOUT_KEY = 'pinLockout_v1';
export const ATTEMPTS_PER_STAGE = 5;
// Delay after every 5 consecutive failures: 30s, 1m, 5m, 15m, then 1h each time.
export const LOCKOUT_STEPS_MS = [30e3, 60e3, 5 * 60e3, 15 * 60e3, 60 * 60e3];

export const EMPTY_LOCKOUT = Object.freeze({ failures: 0, lockStartedAt: 0, lockMs: 0 });

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isTime = (n) => Number.isFinite(n) && n >= 0;

/** Lock duration triggered by reaching `failures` consecutive failures (0 if none). */
export function lockoutDurationFor(failures) {
  if (!isCount(failures) || failures === 0 || failures % ATTEMPTS_PER_STAGE !== 0) return 0;
  const stage = failures / ATTEMPTS_PER_STAGE;
  return LOCKOUT_STEPS_MS[Math.min(stage, LOCKOUT_STEPS_MS.length) - 1];
}

/** Validate stored state; anything unreadable starts from a clean counter. */
export function parseLockout(raw) {
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (s && isCount(s.failures) && isTime(s.lockStartedAt) && isTime(s.lockMs)
      && s.lockMs <= LOCKOUT_STEPS_MS[LOCKOUT_STEPS_MS.length - 1]) {
      return { failures: s.failures, lockStartedAt: s.lockStartedAt, lockMs: s.lockMs };
    }
  } catch (_) { /* fall through */ }
  return { ...EMPTY_LOCKOUT };
}

/**
 * If the wall clock is now earlier than when the lock started (clock moved back),
 * restart the lock from now. This never extends a lock beyond its own duration,
 * so a legitimate clock correction can't lock the owner out for hours.
 */
export function reanchorLockout(state, nowWall) {
  if (state.lockMs > 0 && nowWall < state.lockStartedAt) return { ...state, lockStartedAt: nowWall };
  return state;
}

/** Milliseconds left on the current lock according to the wall clock. */
export function wallRemainingMs(state, nowWall) {
  if (!state.lockMs) return 0;
  if (nowWall < state.lockStartedAt) return state.lockMs;
  return Math.max(0, state.lockStartedAt + state.lockMs - nowWall);
}

/**
 * Effective remaining time. `monoUntil` is a deadline on the monotonic clock set
 * while the app is running, so moving the wall clock forward mid-session cannot
 * shorten a lock. Across restarts only the (re-anchored) wall clock is available.
 */
export function effectiveRemainingMs(state, nowWall, monoUntil, nowMono) {
  const wall = wallRemainingMs(state, nowWall);
  const mono = Number.isFinite(monoUntil) && Number.isFinite(nowMono) ? Math.max(0, monoUntil - nowMono) : 0;
  return Math.max(wall, mono);
}

/** State after one more failed attempt (starts a lock on every 5th failure). */
export function recordFailure(state, nowWall) {
  const failures = state.failures + 1;
  const lockMs = lockoutDurationFor(failures);
  return lockMs ? { failures, lockStartedAt: nowWall, lockMs } : { failures, lockStartedAt: 0, lockMs: 0 };
}

/** Attempts left before the next lock. */
export function attemptsLeft(state) {
  return ATTEMPTS_PER_STAGE - (state.failures % ATTEMPTS_PER_STAGE);
}

export function formatRemaining(ms) {
  const total = Math.max(1, Math.ceil(ms / 1000));
  if (total < 60) return `${total}s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')} min`;
}

export async function loadLockout(store) {
  try {
    return parseLockout(await store.getItemAsync(LOCKOUT_KEY));
  } catch (_) {
    return { ...EMPTY_LOCKOUT };
  }
}

/** Persist state. Returns false on failure; callers still enforce the lock in memory. */
export async function saveLockout(store, state) {
  try {
    await store.setItemAsync(LOCKOUT_KEY, JSON.stringify(state));
    return true;
  } catch (_) {
    return false;
  }
}

/** Monotonic clock (does not jump when the user changes the device time). */
export function monoNow() {
  const p = typeof globalThis !== 'undefined' ? globalThis.performance : undefined;
  return p && typeof p.now === 'function' ? p.now() : Date.now();
}
