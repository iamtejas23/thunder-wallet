const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, loadFresh } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// Disposable in-memory SecureStore. Records every key written so tests can prove
// the lockout never touches the PIN or any other stored data.
function fakeSecureStore({ failWrites = false } = {}) {
  const data = new Map([['appPin', '1234']]);
  const writes = [];
  return {
    data,
    writes,
    getItemAsync: async (k) => (data.has(k) ? data.get(k) : null),
    setItemAsync: async (k, v) => {
      if (failWrites) throw new Error('keystore unavailable');
      writes.push(k);
      data.set(k, v);
    },
    deleteItemAsync: async () => { throw new Error('lockout must never delete'); },
  };
}

const L = () => loadFresh('PinLockout.js');
const SEC = 1000;
const MIN = 60 * SEC;

describe('C1 · persistent PIN lockout', () => {
  test('progressive delays: 30s, 1m, 5m, 15m, then 1h every 5 failures', () => {
    const { lockoutDurationFor } = L();
    const expected = { 5: 30 * SEC, 10: MIN, 15: 5 * MIN, 20: 15 * MIN, 25: 60 * MIN, 30: 60 * MIN, 100: 60 * MIN };
    for (const [n, ms] of Object.entries(expected)) assert.equal(lockoutDurationFor(Number(n)), ms, `failures=${n}`);
    for (const n of [0, 1, 4, 6, 9, 11]) assert.equal(lockoutDurationFor(n), 0, `failures=${n}`);
  });

  test('an app restart keeps the failure count (no fresh attempts)', async () => {
    const { recordFailure, saveLockout, loadLockout, EMPTY_LOCKOUT, attemptsLeft } = L();
    const store = fakeSecureStore();
    let s = { ...EMPTY_LOCKOUT };
    for (let i = 0; i < 4; i += 1) { s = recordFailure(s, 1000); await saveLockout(store, s); }
    // "Restart": a fresh module instance reads the same storage.
    const after = await L().loadLockout(store);
    assert.equal(after.failures, 4);
    assert.equal(attemptsLeft(after), 1);
    const fifth = recordFailure(after, 2000);
    assert.equal(fifth.lockMs, 30 * SEC);
    assert.equal(fifth.lockStartedAt, 2000);
    assert.equal((await loadLockout(store)).failures, 4, 'not yet saved');
  });

  test('a restart during a lock keeps the remaining time', async () => {
    const { recordFailure, saveLockout, wallRemainingMs } = L();
    const store = fakeSecureStore();
    let s = { failures: 4, lockStartedAt: 0, lockMs: 0 };
    s = recordFailure(s, 10 * SEC);
    await saveLockout(store, s);
    const reloaded = await L().loadLockout(store);
    assert.equal(wallRemainingMs(reloaded, 20 * SEC), 20 * SEC);
  });

  test('the counter is not reset when a lock expires (delays escalate)', () => {
    const { recordFailure, wallRemainingMs, EMPTY_LOCKOUT } = L();
    let s = { ...EMPTY_LOCKOUT };
    let t = 0;
    for (let i = 0; i < 5; i += 1) s = recordFailure(s, t);
    assert.equal(s.lockMs, 30 * SEC);
    t += 31 * SEC;
    assert.equal(wallRemainingMs(s, t), 0);
    for (let i = 0; i < 5; i += 1) s = recordFailure(s, t);
    assert.equal(s.failures, 10);
    assert.equal(s.lockMs, MIN);
  });

  test('a correct PIN clears the counter', async () => {
    const { saveLockout, loadLockout, EMPTY_LOCKOUT } = L();
    const store = fakeSecureStore();
    await saveLockout(store, { failures: 7, lockStartedAt: 0, lockMs: 0 });
    await saveLockout(store, EMPTY_LOCKOUT);
    assert.deepEqual(await loadLockout(store), { failures: 0, lockStartedAt: 0, lockMs: 0 });
  });

  test('clock moved backwards restarts the lock from now, never longer than its duration', () => {
    const { reanchorLockout, wallRemainingMs } = L();
    const s = { failures: 10, lockStartedAt: 1_000_000, lockMs: MIN };
    assert.equal(wallRemainingMs(s, 500_000), MIN, 'still locked while clock is behind');
    const a = reanchorLockout(s, 500_000);
    assert.equal(a.lockStartedAt, 500_000);
    assert.equal(wallRemainingMs(a, 500_000 + 30 * SEC), 30 * SEC);
    assert.equal(reanchorLockout(s, 1_000_100), s, 'no change when clock is normal');
  });

  test('clock moved forwards during a session does not shorten the lock', () => {
    const { effectiveRemainingMs } = L();
    const s = { failures: 15, lockStartedAt: 0, lockMs: 5 * MIN };
    const monoUntil = 1000 + 5 * MIN; // set when the lock started (mono t=1000)
    // Wall clock jumped 1 day ahead after 10s of real time.
    assert.equal(effectiveRemainingMs(s, 24 * 60 * MIN, monoUntil, 1000 + 10 * SEC), 5 * MIN - 10 * SEC);
  });

  test('tampered or corrupt state is rejected; oversized locks are not accepted', () => {
    const { parseLockout } = L();
    const empty = { failures: 0, lockStartedAt: 0, lockMs: 0 };
    for (const raw of [null, '', 'nope', '{"failures":-1}', '{"failures":1.5,"lockStartedAt":0,"lockMs":0}',
      JSON.stringify({ failures: 5, lockStartedAt: 0, lockMs: 10 * 60 * MIN })]) {
      assert.deepEqual(parseLockout(raw), empty, String(raw));
    }
    assert.deepEqual(parseLockout('{"failures":3,"lockStartedAt":5,"lockMs":0}'), { failures: 3, lockStartedAt: 5, lockMs: 0 });
  });

  test('existing v3.1.2 installs (no lockout key) start with a clean counter', async () => {
    const store = fakeSecureStore();
    assert.deepEqual(await L().loadLockout(store), { failures: 0, lockStartedAt: 0, lockMs: 0 });
    assert.equal(store.data.get('appPin'), '1234', 'PIN untouched');
  });

  test('lockout only writes its own key and never deletes anything', async () => {
    const { recordFailure, saveLockout, EMPTY_LOCKOUT, LOCKOUT_KEY } = L();
    const store = fakeSecureStore();
    let s = { ...EMPTY_LOCKOUT };
    for (let i = 0; i < 30; i += 1) { s = recordFailure(s, i); await saveLockout(store, s); }
    assert.deepEqual([...new Set(store.writes)], [LOCKOUT_KEY]);
    assert.equal(store.data.get('appPin'), '1234');
  });

  test('a storage failure is reported, not thrown', async () => {
    const { saveLockout } = L();
    assert.equal(await saveLockout(fakeSecureStore({ failWrites: true }), { failures: 1, lockStartedAt: 0, lockMs: 0 }), false);
  });

  test('PinScreen persists each attempt before comparing and never deletes data on failure', () => {
    const src = read('PinScreen.js');
    const verify = src.slice(src.indexOf('const verifyPin'), src.indexOf('const handleKey'));
    const saveAt = verify.indexOf('await saveLockout(SecureStore, pending)');
    const compareAt = verify.indexOf('await getStoredPin()');
    assert.ok(saveAt > 0 && compareAt > saveAt, 'attempt must be saved before comparing');
    assert.doesNotMatch(verify, /deleteItemAsync|removeItem|clear\(/);
    assert.doesNotMatch(src, /MAX_ATTEMPTS|LOCKOUT_MS|failedAttempts/, 'old in-memory lockout removed');
    assert.match(src, /const inputDisabled = locked \|\| !lockLoaded;/);
    assert.match(src, /phase === 'verify'\) \{\n\s+checkingRef\.current = true;[\s\S]*?verifyPin\(pin\)/, 'change-PIN verify uses the same lockout');
  });

  test('formatRemaining', () => {
    const { formatRemaining } = L();
    assert.equal(formatRemaining(30 * SEC), '30s');
    assert.equal(formatRemaining(400), '1s');
    assert.equal(formatRemaining(5 * MIN), '5:00 min');
    assert.equal(formatRemaining(61 * MIN + 5 * SEC), '61:05 min');
  });
});

describe('C2 · re-lock after background', () => {
  const R = () => loadFresh('AppLock.js');
  const base = { hiddenAtWall: 1_000_000, hiddenAtMono: 5000 };

  test('short switches stay unlocked; 30s or more re-locks', () => {
    const { shouldRelock, RELOCK_AFTER_MS } = R();
    assert.equal(RELOCK_AFTER_MS, 30 * SEC);
    assert.equal(shouldRelock({ ...base, nowWall: 1_000_000 + 29 * SEC, nowMono: 5000 + 29 * SEC }), false);
    assert.equal(shouldRelock({ ...base, nowWall: 1_000_000 + 30 * SEC, nowMono: 5000 + 30 * SEC }), true);
  });

  test('deep sleep (monotonic clock paused) still re-locks via the wall clock', () => {
    assert.equal(R().shouldRelock({ ...base, nowWall: 1_000_000 + 10 * MIN, nowMono: 5000 + 2 * SEC }), true);
  });

  test('wall clock moved back to fake a short absence still re-locks', () => {
    const { shouldRelock } = R();
    assert.equal(shouldRelock({ ...base, nowWall: 1_000_000 + 5 * SEC, nowMono: 5000 + 10 * MIN }), true, 'monotonic shows 10 min');
    assert.equal(shouldRelock({ ...base, nowWall: 999_000, nowMono: 5000 + 1 * SEC }), true, 'negative wall time');
  });

  test('nothing recorded means no re-lock', () => {
    assert.equal(R().shouldRelock({ hiddenAtWall: undefined, nowWall: 5, nowMono: 5 }), false);
  });

  test('App.js re-locks over the still-mounted app and the lock cannot be dismissed', () => {
    const app = read('App.js');
    assert.match(app, /AppState\.addEventListener\('change'/);
    assert.match(app, /shouldRelock\(\{/);
    assert.match(app, /pinEnabledRef\.current = v === 'true'/, 'only re-locks when a PIN is enabled');
    assert.match(app, /<Modal visible animationType="none" onRequestClose=\{\(\) => \{\}\}>/);
    assert.match(app, /<PinScreen mode="check" onSuccess=\{\(\) => setRelocked\(false\)\} \/>/);
    // MainApp is not swapped out while locked (no unmount mid-save).
    assert.match(app, /\{content\}\n\s+\{inMainApp && relocked && \(/);
  });
});

describe('C3 · screenshot protection stays on', () => {
  const sources = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));

  test('no app code ever lifts screen-capture protection', () => {
    const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const f of sources) assert.doesNotMatch(code(read(f)), /allowScreenCaptureAsync|usePreventScreenCapture/, f);
  });

  test('App.js holds an app-wide screen-capture block and MainActivity sets FLAG_SECURE', () => {
    assert.match(read('App.js'), /ScreenCapture\.preventScreenCaptureAsync\('app'\)/);
    assert.match(read('android/app/src/main/java/com/tejas8787/thunderwallet/MainActivity.kt'),
      /window\.addFlags\(WindowManager\.LayoutParams\.FLAG_SECURE\)/);
  });

  test('React Native modals copy FLAG_SECURE from the activity', () => {
    const modal = fs.readFileSync(path.join(ROOT, 'node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/modal/ReactModalHostView.kt'), 'utf8');
    assert.match(modal, /isFlagSecureSet\(currentActivity\)/);
  });
});
