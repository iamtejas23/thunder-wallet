const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WORKFLOW = '.github/workflows/android-release.yml';
// Certificate of every installed release from v3.1.1 on. Changing it breaks in-place updates.
const SIGNING_CERT = '9b8d9e6622c1d34613562a56f38b2158f62a3ff3d032b3e5ae3b06147ac9a324';

describe('release signing', () => {
  test('workflow never generates or caches a signing key', () => {
    const wf = read(WORKFLOW);
    assert.doesNotMatch(wf, /genkeypair/);
    assert.doesNotMatch(wf, /ci-release\.keystore|thunder-wallet-ci-keystore/);
    assert.doesNotMatch(wf, /CI_STORE_PASS/);
  });

  test('workflow requires all four signing secrets', () => {
    const wf = read(WORKFLOW);
    for (const s of ['RELEASE_KEYSTORE_BASE64', 'RELEASE_KEYSTORE_PASSWORD', 'RELEASE_KEY_ALIAS', 'RELEASE_KEY_PASSWORD']) {
      assert.match(wf, new RegExp(`${s}: \\$\\{\\{ secrets\\.${s} \\}\\}`));
    }
    assert.match(wf, /Missing signing secrets/);
  });

  test('workflow pins the established certificate and application ID', () => {
    const wf = read(WORKFLOW);
    assert.match(wf, new RegExp(`EXPECTED_SIGNING_CERT_SHA256: ${SIGNING_CERT}`));
    assert.match(wf, /EXPECTED_APPLICATION_ID: com\.tejas8787\.thunderwallet/);
    assert.match(wf, /apksigner" verify --print-certs/);
  });

  test('workflow cleans up signing material', () => {
    assert.match(read(WORKFLOW), /name: Remove signing material\n\s+if: always\(\)/);
  });

  test('every action is pinned to a full commit SHA', () => {
    const uses = [...read(WORKFLOW).matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    assert.ok(uses.length >= 5);
    for (const u of uses) assert.match(u, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `unpinned action: ${u}`);
  });

  test('published APKs are never overwritten', () => {
    const wf = read(WORKFLOW);
    assert.doesNotMatch(wf, /--clobber/);
    assert.match(wf, /Refusing to overwrite a published APK/);
  });

  test('run scripts never interpolate ${{ }} expressions directly', () => {
    // Parse step blocks: any `run: |` body must not contain ${{ ... }}.
    const lines = read(WORKFLOW).split('\n');
    let inRun = false; let indent = 0;
    for (const [i, line] of lines.entries()) {
      const m = line.match(/^(\s*)run: \|/);
      if (m) { inRun = true; indent = m[1].length; continue; }
      if (inRun && line.trim() && line.search(/\S/) <= indent) inRun = false;
      if (inRun) assert.doesNotMatch(line, /\$\{\{/, `expression in run script at line ${i + 1}`);
    }
  });

  test('release tag is validated before it becomes a file name or output', () => {
    assert.match(read(WORKFLOW), /RELEASE_TAG" =~ \^\[A-Za-z0-9\]\[A-Za-z0-9._-\]\{0,63\}\$/);
  });

  test('Gradle refuses debug-key release signing on CI', () => {
    const gradle = read('android/app/build.gradle');
    assert.match(gradle, /System\.getenv\('CI'\) == 'true'/);
    assert.match(gradle, /Refusing to sign with the debug key/);
  });
});
