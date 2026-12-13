// Smart Expense Capture: privacy, permission and offline guarantees.
// Static checks on the shipped sources, plus a run of the pipeline with every
// network API made to throw.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, loadFresh } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const listFiles = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
  const rel = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === 'build' ? [] : listFiles(rel);
  return [rel];
});
// Comments may describe what is avoided; only code counts.
const stripComments = (src) => src.replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[^:])\/\/.*$/gm, '$1');

const CAPTURE_SOURCES = [
  ...listFiles('capture'),
  'SmartCaptureModal.js',
  ...listFiles('modules/thunder-ocr').filter((f) => /\.(js|kt|gradle)$/.test(f)),
];

describe('no network, analytics or cloud OCR', () => {
  test('capture code never touches the network', () => {
    for (const file of CAPTURE_SOURCES) {
      const code = stripComments(read(file));
      for (const banned of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /https?:\/\//, /\baxios\b/, /java\.net\./, /okhttp/i, /HttpURLConnection/]) {
        assert.ok(!banned.test(code), `${file} must not use ${banned}`);
      }
    }
  });

  test('no analytics, crash reporting or tracking libraries', () => {
    for (const file of CAPTURE_SOURCES) {
      const code = stripComments(read(file));
      assert.ok(!/analytics|firebase|sentry|crashlytics|amplitude|mixpanel|segment\.io/i.test(code), file);
    }
    const pkg = JSON.parse(read('package.json'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    assert.ok(!deps.some((d) => /analytics|firebase|sentry|crashlytics|amplitude|mixpanel/i.test(d)), deps.join(','));
  });

  test('shared content is read raw: the resolver that may go online is not used', () => {
    const code = stripComments(read('capture/shareInbox.js'));
    assert.ok(code.includes('getSharedPayloads'));
    assert.ok(!code.includes('getResolvedSharedPayloadsAsync'));
  });

  test('OCR uses ML Kit\'s bundled on-device model, not a downloaded or cloud one', () => {
    const gradle = read('modules/thunder-ocr/android/build.gradle');
    assert.match(gradle, /implementation 'com\.google\.mlkit:text-recognition:/);
    assert.ok(!/play-services-mlkit|cloud|vision-api|firebase/i.test(stripComments(gradle)));
    const kt = read('modules/thunder-ocr/android/src/main/java/expo/modules/thunderocr/ThunderOcrModule.kt');
    assert.match(kt, /TextRecognizerOptions\.DEFAULT_OPTIONS/);
  });

  test('the whole pipeline runs with every network API disabled', async () => {
    const saved = { fetch: globalThis.fetch, XMLHttpRequest: globalThis.XMLHttpRequest, WebSocket: globalThis.WebSocket };
    const boom = () => { throw new Error('network used'); };
    globalThis.fetch = boom; globalThis.XMLHttpRequest = boom; globalThis.WebSocket = boom;
    try {
      const { captureFromText, captureFromImage } = loadFresh('capture/pipeline.js');
      const r = captureFromText('Rs 500 debited from A/c XX1234 on 12-12-26 to swiggy@icici. UPI Ref 612345678901');
      assert.equal(r.fields.amount.value, 500);
      const out = await captureFromImage('file:///x.png', { recognize: async () => ({ text: '₹500\nPaid to Swiggy\n12 Dec 2026' }) });
      assert.equal(out.ok, true);
      const { findPossibleDuplicates } = loadFresh('capture/duplicates.js');
      findPossibleDuplicates({ type: 'expense', amount: 500, date: new Date().toISOString() }, []);
      const { suggestCategory } = loadFresh('capture/categorySuggest.js');
      suggestCategory({ merchant: 'Swiggy', type: 'expense', categories: ['Food'] });
    } finally {
      Object.assign(globalThis, saved);
    }
  });
});

describe('permissions', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const requested = [...manifest.matchAll(/<uses-permission android:name="([^"]+)"(?![^>]*tools:node="remove")[^>]*\/>/g)].map((m) => m[1]);

  test('no SMS, media, storage, camera or contacts permission is requested', () => {
    for (const p of requested) {
      assert.ok(!/SMS|MEDIA|STORAGE|CAMERA|CONTACTS|CALL_LOG/.test(p), `unexpected permission ${p}`);
    }
    assert.deepEqual(requested.sort(), ['android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS', 'android.permission.VIBRATE'].sort());
  });

  test('media/storage permissions merged from libraries are still stripped', () => {
    for (const p of ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_AUDIO']) {
      assert.match(manifest, new RegExp(`android.permission.${p}" tools:node="remove"`));
    }
  });

  test('app.json asks for no new permission and keeps media permissions blocked', () => {
    const { android } = JSON.parse(read('app.json')).expo;
    assert.ok(!android.permissions.some((p) => /SMS|MEDIA|STORAGE|CAMERA/.test(p)));
    assert.ok(android.blockedPermissions.includes('android.permission.READ_MEDIA_IMAGES'));
  });

  test('share targets: SEND for text and images, SEND_MULTIPLE for images only', () => {
    const filters = [...manifest.matchAll(/<action android:name="android.intent.action.(SEND(?:_MULTIPLE)?)"\/>[\s\S]*?<data android:mimeType="([^"]+)"\/>/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.deepEqual(filters.sort(), ['SEND image/*', 'SEND text/plain', 'SEND_MULTIPLE image/*']);
    const plugin = JSON.parse(read('app.json')).expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-sharing');
    assert.deepEqual(plugin[1].android, { enabled: true, singleShareMimeTypes: ['text/plain', 'image/*'], multipleShareMimeTypes: ['image/*'] });
  });

  test('ML Kit usage telemetry cannot be uploaded (datatransport cct backend removed)', () => {
    assert.match(manifest, /<meta-data android:name="backend:com\.google\.android\.datatransport\.cct\.CctBackendFactory" tools:node="remove"\/>/);
  });

  test('screenshots are chosen in the system picker, not by reading the gallery', () => {
    const code = stripComments(read('capture/ocr.js'));
    assert.match(code, /DocumentPicker\.getDocumentAsync\(\{ type: \['image\/\*'\]/);
    assert.ok(!/MediaLibrary|ImagePicker|requestPermissions/i.test(code));
  });
});

describe('financial data safety', () => {
  test('Smart Capture never writes wallet data itself: saves go through MainApp\'s guarded write', () => {
    const modal = stripComments(read('SmartCaptureModal.js'));
    assert.ok(!/AsyncStorage\.(setItem|removeItem|multiSet|multiRemove|clear)/.test(modal));
    for (const file of listFiles('capture')) {
      const code = stripComments(read(file));
      assert.ok(!/['"]transactions['"]/.test(code), `${file} must not reference the transactions key`);
      assert.ok(!/removeItem|multiRemove|\.clear\(/.test(code), `${file} must not delete storage`);
    }
    const main = read('MainApp.js');
    const fn = main.slice(main.indexOf('const saveCapturedTransaction'), main.indexOf('const deleteTransaction'));
    assert.match(fn, /persistTransactions\(next\)/);
    assert.match(fn, /\[normalizeTransaction\(tx\), \.\.\.transactions\]/); // prepend only; nothing replaced or removed
  });

  test('only the picker\'s own cache copy of a screenshot is ever deleted', () => {
    const code = stripComments(read('capture/ocr.js'));
    assert.match(code, /!uri\.startsWith\(cache\)\) return/);
  });

  test('editing a transaction keeps its other fields', () => {
    assert.match(read('MainApp.js'), /t\.id === editingTransaction\.id \? \{ \.\.\.t, \.\.\.txData \} : t/);
  });

  test('shared content waits while the PIN lock is showing', () => {
    assert.match(read('App.js'), /<MainApp locked=\{relocked\} \/>/);
    assert.match(read('MainApp.js'), /if \(locked \|\| isModalVisible\) return;/);
  });
});
