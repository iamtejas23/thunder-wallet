import AsyncStorage from '@react-native-async-storage/async-storage';

// ── Non-destructive wallet loading ─────────────────────────────────────────────
//
// Each key is read and validated on its own. If one key cannot be read, the
// others still load. The unreadable value is never overwritten: it is copied to
// `<key>__unreadable_backup` (only if no copy exists yet) and reported in
// `failedKeys` so the app can pause saving to that key. Nothing is deleted.

export const WALLET_KEYS = {
  transactions: 'transactions',
  monthlyBudget: 'monthlyBudget',
  goals: 'savingsGoals',
  categoryBudgets: 'categoryBudgets',
  bills: 'bills_v2',
  savings: 'savings_v1',
  hideBalanceFeature: 'hideBalanceFeature',
  dailySpendLimit: 'dailySpendLimit',
};

export const UNREADABLE_SUFFIX = '__unreadable_backup';

// Human-readable names for error messages.
export const WALLET_KEY_LABELS = {
  transactions: 'Transactions',
  savingsGoals: 'Savings goals',
  categoryBudgets: 'Category budgets',
  bills_v2: 'Bills',
  savings_v1: 'Savings',
};

const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isArrayOfObjects = (v) => Array.isArray(v) && v.every(isPlainObject);

// Record collections: corruption here must block writes to protect the data.
const COLLECTIONS = {
  transactions: isArrayOfObjects,
  goals: isArrayOfObjects,
  bills: isArrayOfObjects,
  savings: isArrayOfObjects,
  categoryBudgets: isPlainObject,
};

const EMPTY = { transactions: [], goals: [], bills: [], savings: [], categoryBudgets: {} };

async function preserveUnreadable(storage, key, raw) {
  try {
    const backupKey = `${key}${UNREADABLE_SUFFIX}`;
    if ((await storage.getItem(backupKey)) == null) await storage.setItem(backupKey, raw);
  } catch {
    // The original value is still untouched in `key`; writes to it stay blocked.
  }
}

/**
 * Load all wallet data.
 * Returns { values, failedKeys }:
 *  - values: { transactions, goals, bills, savings, categoryBudgets,
 *              monthlyBudget (number|null), hideBalanceFeature (bool|null),
 *              dailySpendLimit (number|null) }
 *  - failedKeys: storage keys whose stored value could not be read. Those keys
 *    were left exactly as they were and must not be written by normal saves.
 */
export async function loadWalletData(storage = AsyncStorage) {
  const fields = Object.keys(WALLET_KEYS);
  const values = { ...EMPTY, monthlyBudget: null, hideBalanceFeature: null, dailySpendLimit: null };
  const failedKeys = [];

  const raws = await Promise.all(fields.map((field) => storage.getItem(WALLET_KEYS[field])));
  const byField = Object.fromEntries(fields.map((f, i) => [f, raws[i]]));

  for (const [field, validate] of Object.entries(COLLECTIONS)) {
    const raw = byField[field];
    if (raw == null) continue;
    let parsed;
    let ok = false;
    try { parsed = JSON.parse(raw); ok = validate(parsed); } catch { ok = false; }
    if (ok) {
      values[field] = parsed;
    } else {
      failedKeys.push(WALLET_KEYS[field]);
      await preserveUnreadable(storage, WALLET_KEYS[field], raw);
    }
  }

  // Scalar settings: an invalid value falls back to the default (as before).
  const budget = Number.parseFloat(byField.monthlyBudget);
  if (Number.isFinite(budget) && budget > 0) values.monthlyBudget = budget;
  if (byField.hideBalanceFeature === 'true' || byField.hideBalanceFeature === 'false') {
    values.hideBalanceFeature = byField.hideBalanceFeature === 'true';
  }
  const limit = Number.parseFloat(byField.dailySpendLimit);
  if (Number.isFinite(limit) && limit > 0) values.dailySpendLimit = limit;

  return { values, failedKeys };
}
