const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, loadFresh } = require('./setup');

const fsMock = require('expo-file-system/legacy'); // the harness's empty fake
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const HOUR = 60 * 60 * 1000;

describe('export copies inside the app', () => {
  const NOW = Date.parse('2026-12-18T12:00:00Z');
  let files; let broken;
  beforeEach(() => {
    broken = false;
    files = new Map([
      ['doc/thunder-wallet-backup-1.json', NOW - 48 * HOUR],
      ['doc/thunder-wallet-2026-11.pdf', NOW - 25 * HOUR],
      ['doc/thunder-wallet-transactions-2.csv', NOW - HOUR],
      ['doc/other.json', NOW - 480 * HOUR],
      ['cache/DocumentPicker', NOW],
      ['cache/Print', NOW],
      ['cache/image_cache', NOW],
    ]);
    Object.assign(fsMock, {
      documentDirectory: 'doc/',
      cacheDirectory: 'cache/',
      readDirectoryAsync: async (dir) => [...files.keys()].filter((f) => f.startsWith(dir)).map((f) => f.slice(dir.length)),
      getInfoAsync: async (uri) => (files.has(uri) ? { exists: true, modificationTime: files.get(uri) && files.get(uri) / 1000 } : { exists: false }),
      deleteAsync: async (uri) => { if (broken) throw new Error('disk'); files.delete(uri); },
    });
  });

  test('a new export removes only the app\'s own copies older than a day', async () => {
    await loadFresh('ExportFiles.js').deleteOldExports(NOW);
    assert.deepEqual([...files.keys()].filter((f) => f.startsWith('doc/')), ['doc/thunder-wallet-transactions-2.csv', 'doc/other.json']);
    assert.ok(files.has('cache/DocumentPicker'));
  });

  test('a file with no known date is kept, and a failed clean-up never stops an export', async () => {
    files = new Map([['doc/thunder-wallet-backup-9.json', undefined]]);
    const { deleteOldExports } = loadFresh('ExportFiles.js');
    await deleteOldExports(NOW);
    assert.equal(files.size, 1);
    files.set('doc/thunder-wallet-backup-9.json', NOW - 48 * HOUR);
    broken = true;
    await deleteOldExports(NOW);
  });

  test('reset removes every copy and picked file, nothing else, and reports a failure', async () => {
    const { deleteAllExports } = loadFresh('ExportFiles.js');
    await deleteAllExports();
    assert.deepEqual([...files.keys()], ['doc/other.json', 'cache/image_cache']);
    files.set('doc/thunder-wallet-backup-1.json', NOW);
    broken = true;
    await assert.rejects(deleteAllExports());
  });

  test('all three exports clean up first, and reset only says "Done" when it worked', () => {
    const backup = read('BackupService.js');
    assert.ok(backup.indexOf('await deleteOldExports()') < backup.indexOf('writeAsStringAsync(path'));
    assert.equal(read('TransactionList.js').match(/await deleteOldExports\(\);/g).length, 2);
    assert.match(read('MainApp.js'), /await deleteAllExports\(\);/);
    assert.match(read('SettingsScreen.js'), /if \(await resetAllData\(\)\) Alert\.alert\('Done'/);
  });
});

describe('savings goals', () => {
  const G = () => loadFresh('Goals.js');
  const form = { name: ' Trip ', target: '30000', saved: '500', deadline: '05/03/2027' };

  test('a valid form gives clean fields, and the deadline survives a round trip', () => {
    const { readGoalForm, formatDeadline } = G();
    const { fields, error } = readGoalForm(form);
    assert.equal(error, undefined);
    assert.equal(fields.name, 'Trip');
    assert.equal(fields.target, 30000);
    assert.equal(fields.savedAmount, 500);
    assert.equal(formatDeadline(fields.deadline), '05/03/2027');
    assert.deepEqual([readGoalForm({ ...form, saved: '', deadline: '' }).fields].map((f) => [f.savedAmount, f.deadline]), [[0, null]]);
  });

  test('mistakes are reported instead of being dropped', () => {
    const { readGoalForm } = G();
    for (const bad of [{ name: ' ' }, { target: '0' }, { target: 'x' }, { saved: 'abc' }, { deadline: '31/02/2027' }, { deadline: 'soon' }]) {
      assert.ok(readGoalForm({ ...form, ...bad }).error, JSON.stringify(bad));
    }
  });

  test('editing keeps the goal and lets it be reached again', () => {
    const { applyGoalEdit } = G();
    const goal = { id: 'g', name: 'Trip', target: 100, savedAmount: 100, icon: 'airplane', createdAt: 'x', celebratedAt: 'y' };
    assert.deepEqual(applyGoalEdit(goal, { savedAmount: 40 }), { id: 'g', name: 'Trip', target: 100, savedAmount: 40, icon: 'airplane', createdAt: 'x' });
    assert.equal(applyGoalEdit(goal, { savedAmount: 120 }).celebratedAt, 'y');
  });
});

describe('Google Play rules', () => {
  test('no exact alarm permission is requested anywhere', () => {
    assert.doesNotMatch(read('app.json') + read('android/app/src/main/AndroidManifest.xml'), /EXACT_ALARM/);
  });

  test('bills and cards use no company logos', () => {
    const bills = read('BillsScreen.js');
    assert.doesNotMatch(bills, /FontAwesome|fa5Brand|brandLetter|icon: 'logo-/);
    assert.match(bills, /icon\.startsWith\('logo-'\) \? 'receipt'/); // bills saved by older versions
    assert.doesNotMatch(read('CardScreen.js'), /#EB001B|#F79E1B|AMERICAN/);
  });
});

describe('screens', () => {
  test('calendar day numbers have readable contrast at every shade, in both themes', () => {
    const { darkColors, lightColors } = loadFresh('ThemeContext.js');
    const { contrastOn, readableOn } = loadFresh('Contrast.js');
    for (const C of [darkColors, lightColors]) {
      assert.ok(contrastOn(C.text2, C.cardInner, 1, C.card) >= 4.5);
      for (let t = 0.01; t <= 1; t += 0.01) {
        const o = 0.14 + t * 0.76;
        const text = readableOn(C.accentFill, o, C.card);
        const ratio = contrastOn(text, C.accentFill, o, C.card);
        assert.ok(ratio >= 4.5, `${C.isDark ? 'dark' : 'light'} ${t.toFixed(2)}: ${ratio.toFixed(2)}`);
      }
    }
  });

  test('a failing screen shows a message, without storing or sending the error', () => {
    const code = read('ErrorBoundary.js');
    assert.match(code, /getDerivedStateFromError/);
    assert.doesNotMatch(code, /fetch\(|AsyncStorage|console\./);
    assert.match(read('App.js'), /if \(content\) content = <ErrorBoundary>\{content\}<\/ErrorBoundary>;/);
  });
});
