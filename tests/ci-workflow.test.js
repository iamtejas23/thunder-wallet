/**
 * The PR test workflow must stay least-privilege: read-only token, no
 * secrets, no Android build/sign/publish, pinned actions, and a stable job
 * name that branch protection can require ("npm test").
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./setup');

const WORKFLOW = '.github/workflows/tests.yml';
const wf = fs.readFileSync(path.join(ROOT, WORKFLOW), 'utf8');
const code = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

describe('tests workflow', () => {
  test('runs on PRs into master and pushes to master only', () => {
    assert.match(code, /^on:\n {2}pull_request:\n {4}branches: \[master\]\n {2}push:\n {4}branches: \[master\]\n\n/m);
    assert.doesNotMatch(code, /pull_request_target|workflow_run|workflow_dispatch|schedule:|tags:/);
  });

  test('read-only token and no secrets', () => {
    assert.match(code, /^permissions:\n {2}contents: read\n/m);
    assert.equal((code.match(/permissions:/g) || []).length, 1, 'no job-level permission overrides');
    assert.doesNotMatch(code, /: write\b|write-all|secrets\.|GITHUB_TOKEN|github\.token|RELEASE_/);
    assert.match(code, /persist-credentials: false/);
  });

  test('never builds, signs, publishes or deploys', () => {
    assert.doesNotMatch(code, /gradlew|assembleRelease|apksigner|keystore|keytool|gh release|upload-artifact|deploy|pages|git push|git tag|eas /i);
    assert.match(code, /run: npm ci --ignore-scripts --no-audit --no-fund\n/);
    assert.match(code, /run: npm test\n/);
  });

  test('every action is pinned to a full commit SHA', () => {
    const uses = [...code.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    assert.ok(uses.length >= 2);
    for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, u);
  });

  test('stable names for required status checks', () => {
    assert.match(code, /^name: Tests\n/m);
    assert.match(code, /^jobs:\n {2}test:\n {4}name: npm test\n/m);
    assert.match(code, /timeout-minutes: \d+/);
  });

  test('run scripts are valid bash', () => {
    for (const m of code.matchAll(/run: (.+)/g)) {
      assert.equal(spawnSync('bash', ['-n'], { input: m[1] }).status, 0, m[1]);
    }
  });
});
