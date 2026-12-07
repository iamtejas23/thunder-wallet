const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { resetStore, loadFresh, LEGACY_WALLET } = require('./setup');

const walletData = () => {
  const d = { ...LEGACY_WALLET };
  ['onboardingDone', 'appTheme', 'pinEnabled', 'cards_meta_v2'].forEach((k) => delete d[k]);
  return d;
};

describe('backup / restore compatibility', () => {
  beforeEach(() => resetStore());

  test('old backup (pre-currency, no currency field) restores unchanged; currency kept', () => {
    const B = loadFresh('BackupService.js');
    const { pairs, restore } = B.parseRestorePayload({ version: 1, exportedAt: '2026-01-01T00:00:00Z', data: walletData() });
    const map = Object.fromEntries(pairs);
    assert.equal(restore.currency, null);
    assert.equal(map.transactions, LEGACY_WALLET.transactions);
    assert.equal(map.bills_v2, LEGACY_WALLET.bills_v2);
    assert.equal(map.monthlyBudget, '30000');
    assert.ok(!('currencyCode' in map), 'restore must not write currencyCode from data');
  });

  test('new backup carries currency at top level, outside `data`', () => {
    const B = loadFresh('BackupService.js');
    const { restore } = B.parseRestorePayload({ version: 1, currency: 'GBP', data: walletData() });
    assert.equal(restore.currency, 'GBP');
  });

  test('new backups stay restorable by older app versions (no new data keys)', () => {
    const B = loadFresh('BackupService.js');
    const OLD_APP_KEYS = ['transactions', 'monthlyBudget', 'savingsGoals', 'categoryBudgets', 'bills_v2', 'savings_v1', 'hideBalanceFeature', 'dailySpendLimit'];
    assert.deepEqual([...B.BACKUP_KEYS].sort(), [...OLD_APP_KEYS].sort());
  });

  test('unknown currency code in a backup is ignored, data still restorable', () => {
    const B = loadFresh('BackupService.js');
    const { restore } = B.parseRestorePayload({ version: 1, currency: 'ZZZ', data: walletData() });
    assert.equal(restore.currency, null);
    assert.equal(restore.transactions.length, 3);
  });

  test('restored amounts are byte-identical (no conversion, no rounding)', () => {
    const B = loadFresh('BackupService.js');
    const { restore } = B.parseRestorePayload({ version: 1, currency: 'EUR', data: walletData() });
    assert.deepEqual(restore.transactions.map((t) => t.amount), [-500, 30000.5, -499]);
    assert.deepEqual(restore.bills.map((b) => b.amount), [499]);
  });

  test('invalid backups are rejected before anything is written', () => {
    const B = loadFresh('BackupService.js');
    assert.throws(() => B.parseRestorePayload({ version: 2, data: walletData() }));
    assert.throws(() => B.parseRestorePayload({ version: 1, data: { transactions: '{bad' } }));
    assert.throws(() => B.parseRestorePayload({ version: 1, data: { unknownKey: '1' } }));
    assert.throws(() => B.parseRestorePayload({ version: 1, data: {} }));
  });
});
