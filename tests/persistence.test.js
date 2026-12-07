const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, store, AsyncStorage, loadFresh, resetStore, LEGACY_WALLET } = require('./setup');

describe('loadWalletData (startup / upgrade)', () => {
  beforeEach(() => resetStore());

  test('loads an existing (pre-3.1) wallet without modifying storage', async () => {
    resetStore(LEGACY_WALLET);
    const before = new Map(store);
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { values, failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys, []);
    assert.equal(values.transactions.length, 3);
    assert.equal(values.transactions[1].amount, 30000.5);
    assert.equal(values.monthlyBudget, 30000);
    assert.equal(values.bills[0].amount, 499);
    assert.deepEqual(values.categoryBudgets, { Food: 5000, Travel: 2000 });
    assert.equal(values.dailySpendLimit, 1500);
    assert.equal(values.hideBalanceFeature, false);
    assert.deepEqual(new Map(store), before);
  });

  test('loading twice (close & reopen / reboot) gives identical data', async () => {
    resetStore(LEGACY_WALLET);
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const a = await loadWalletData(AsyncStorage);
    const b = await loadWalletData(AsyncStorage);
    assert.deepEqual(a, b);
  });

  test('fresh install loads empty defaults and writes nothing', async () => {
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { values, failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys, []);
    assert.deepEqual(values.transactions, []);
    assert.equal(values.monthlyBudget, null);
    assert.equal(store.size, 0);
  });

  test('one unreadable key does not prevent the others from loading', async () => {
    resetStore({ ...LEGACY_WALLET, savingsGoals: '{not json' });
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { values, failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys, ['savingsGoals']);
    // Keys after the broken one still load (previously they were silently skipped).
    assert.equal(values.bills.length, 1);
    assert.equal(values.savings.length, 1);
    assert.equal(values.transactions.length, 3);
  });

  test('unreadable data is preserved untouched and copied, never deleted', async () => {
    resetStore({ ...LEGACY_WALLET, bills_v2: 'null', transactions: '[1,2' });
    const { loadWalletData, UNREADABLE_SUFFIX } = loadFresh('WalletStorage.js');
    const { failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys.sort(), ['bills_v2', 'transactions']);
    assert.equal(store.get('bills_v2'), 'null');
    assert.equal(store.get('transactions'), '[1,2');
    assert.equal(store.get(`bills_v2${UNREADABLE_SUFFIX}`), 'null');
    assert.equal(store.get(`transactions${UNREADABLE_SUFFIX}`), '[1,2');
  });

  test('an earlier preserved copy is never overwritten', async () => {
    resetStore({ transactions: '[broken-v2', 'transactions__unreadable_backup': '[broken-v1' });
    const { loadWalletData } = loadFresh('WalletStorage.js');
    await loadWalletData(AsyncStorage);
    assert.equal(store.get('transactions__unreadable_backup'), '[broken-v1');
  });

  test('wrong shapes are treated as unreadable, not as empty', async () => {
    resetStore({ transactions: '{"a":1}', categoryBudgets: '[1]', savings_v1: '[null]' });
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys.sort(), ['categoryBudgets', 'savings_v1', 'transactions']);
  });

  test('invalid scalar settings fall back to defaults', async () => {
    resetStore({ monthlyBudget: 'abc', dailySpendLimit: '-5', hideBalanceFeature: 'maybe' });
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { values, failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys, []);
    assert.equal(values.monthlyBudget, null);
    assert.equal(values.dailySpendLimit, null);
    assert.equal(values.hideBalanceFeature, null);
  });
});

describe('static safety checks on app source', () => {
  const sources = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'))
    .map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);

  test('AsyncStorage.clear() is never used', () => {
    for (const [f, src] of sources) assert.doesNotMatch(src, /AsyncStorage\.clear\s*\(/, f);
  });

  test('bulk removal of wallet keys only happens in the confirmed reset flow', () => {
    const main = sources.find(([f]) => f === 'MainApp.js')[1];
    const removals = [...main.matchAll(/AsyncStorage\.removeItem\(/g)].map((m) => m.index);
    const resetStart = main.indexOf('const resetAllData = async');
    const resetEnd = main.indexOf('const wallet = {', resetStart);
    assert.ok(resetStart > 0 && resetEnd > resetStart);
    for (const idx of removals) assert.ok(idx > resetStart && idx < resetEnd, `removeItem outside reset at offset ${idx}`);
  });

  test('startup (App.js) never deletes storage', () => {
    const app = sources.find(([f]) => f === 'App.js')[1];
    assert.doesNotMatch(app, /removeItem|multiRemove|deleteItemAsync|\.clear\(/);
  });

  test('wallet writes are guarded until data has loaded', () => {
    const main = sources.find(([f]) => f === 'MainApp.js')[1];
    for (const fn of ['persistTransactions', 'persistGoals', 'persistSavings', 'persistBills', 'saveCategoryBudgets', 'adjustMonthlyBudget']) {
      const start = main.indexOf(`const ${fn} = async`);
      assert.ok(start > 0, fn);
      const body = main.slice(start, main.indexOf('};', start));
      assert.match(body, /canWrite\(/, `${fn} is not guarded`);
    }
  });

  test('package name is unchanged', () => {
    const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    assert.equal(app.expo.android.package, 'com.tejas8787.thunderwallet');
    const gradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
    assert.match(gradle, /applicationId 'com\.tejas8787\.thunderwallet'/);
  });
});
