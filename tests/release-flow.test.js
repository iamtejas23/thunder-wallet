/**
 * Release flow: version consistency, versionCode increases, tag validation
 * and release eligibility. Integration tests run the real scripts against
 * throwaway git repositories with a local bare "origin"; they never touch
 * this repository, GitHub or any tag outside the temp directory.
 */
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { ROOT } = require('./setup');
const lib = require('../scripts/release-lib');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const WORKFLOW = '.github/workflows/android-release.yml';

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: os.devNull,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Release Test',
  GIT_AUTHOR_EMAIL: 'release-test@example.invalid',
  GIT_COMMITTER_NAME: 'Release Test',
  GIT_COMMITTER_EMAIL: 'release-test@example.invalid',
  GIT_TERMINAL_PROMPT: '0',
};

function fixtureFiles(version, code, { gradleName = version, gradleCode = code, pkgVersion = version } = {}) {
  return {
    appJson: `${JSON.stringify({ expo: { name: 'Thunder Wallet', version, android: { package: 'com.tejas8787.thunderwallet', versionCode: code } } }, null, 2)}\n`,
    packageJson: `${JSON.stringify({ name: 'thunder-wallet', version: pkgVersion, private: true }, null, 2)}\n`,
    packageLock: `${JSON.stringify({ name: 'thunder-wallet', version: pkgVersion, lockfileVersion: 3, requires: true, packages: { '': { name: 'thunder-wallet', version: pkgVersion } } }, null, 2)}\n`,
    buildGradle: `android {\n    defaultConfig {\n        applicationId 'com.tejas8787.thunderwallet'\n        versionCode ${gradleCode}\n        versionName "${gradleName}"\n    }\n}\n`,
  };
}

// ---------------------------------------------------------------- unit tests

describe('release-lib: versions', () => {
  test('parseVersion accepts strict x.y.z only', () => {
    assert.equal(lib.parseVersion('3.1.4').text, '3.1.4');
    assert.equal(lib.parseVersion('0.0.0').text, '0.0.0');
    for (const bad of ['v3.1.4', '3.1', '3.1.4.5', '03.1.4', '3.01.4', '3.1.4-beta', ' 3.1.4', '3.1.4\n', '', 'x.y.z']) {
      assert.throws(() => lib.parseVersion(bad), /Invalid version/, bad);
    }
  });

  test('compareVersions is numeric, not lexical', () => {
    assert.equal(lib.compareVersions('3.1.10', '3.1.9'), 1);
    assert.equal(lib.compareVersions('3.2.0', '3.10.0'), -1);
    assert.equal(lib.compareVersions('3.1.4', '3.1.4'), 0);
  });

  test('bumpVersion handles patch/minor/major/explicit', () => {
    assert.equal(lib.bumpVersion('3.1.3', 'patch'), '3.1.4');
    assert.equal(lib.bumpVersion('3.1.3', 'minor'), '3.2.0');
    assert.equal(lib.bumpVersion('3.1.3', 'major'), '4.0.0');
    assert.equal(lib.bumpVersion('3.1.3', '3.5.0'), '3.5.0');
    assert.throws(() => lib.bumpVersion('3.1.3', 'v3.5.0'));
  });

  test('readVersions + checkConsistency accept matching files', () => {
    const v = lib.readVersions(fixtureFiles('3.1.3', 33));
    assert.deepEqual(lib.checkConsistency(v), []);
    assert.equal(v.appVersion, '3.1.3');
    assert.equal(v.appVersionCode, 33);
  });

  test('checkConsistency reports every mismatching file', () => {
    const cases = [
      [{ pkgVersion: '3.1.2' }, /package\.json version 3\.1\.2/],
      [{ gradleName: '3.1.2' }, /versionName 3\.1\.2/],
      [{ gradleCode: 32 }, /versionCode 32 != app\.json 33/],
    ];
    for (const [opts, re] of cases) {
      const errors = lib.checkConsistency(lib.readVersions(fixtureFiles('3.1.3', 33, opts)));
      assert.ok(errors.some((e) => re.test(e)), `${re} in ${errors}`);
    }
  });

  test('checkConsistency rejects duplicate or missing gradle version fields', () => {
    const files = fixtureFiles('3.1.3', 33);
    files.buildGradle = files.buildGradle.replace('versionCode 33\n', 'versionCode 33\n        versionCode 34\n');
    assert.match(lib.checkConsistency(lib.readVersions(files)).join(' '), /exactly one versionCode/);
    files.buildGradle = 'android {}\n';
    assert.match(lib.checkConsistency(lib.readVersions(files)).join(' '), /exactly one versionName/);
  });

  test('checkConsistency rejects non-integer versionCode', () => {
    const files = fixtureFiles('3.1.3', 33);
    files.appJson = files.appJson.replace('"versionCode": 33', '"versionCode": "33"');
    assert.match(lib.checkConsistency(lib.readVersions(files)).join(' '), /positive integer/);
  });

  test('applyBump changes only the version fields and stays consistent', () => {
    const before = fixtureFiles('3.1.3', 33);
    const afterFiles = lib.applyBump(before, '3.1.4', 34);
    const v = lib.readVersions(afterFiles);
    assert.deepEqual(lib.checkConsistency(v), []);
    assert.equal(v.appVersion, '3.1.4');
    assert.equal(v.appVersionCode, 34);
    assert.deepEqual(afterFiles, fixtureFiles('3.1.4', 34));
    assert.throws(() => lib.applyBump(before, '3.1.4', 0), /Invalid versionCode/);
    assert.throws(() => lib.applyBump({ ...before, buildGradle: 'android {}\n' }, '3.1.4', 34), /exactly one/);
  });

  test('applyBump on the real repository files is byte-identical at the same version', () => {
    const files = {};
    for (const [k, f] of Object.entries(lib.VERSION_FILES)) files[k] = read(f);
    const v = lib.readVersions(files);
    assert.deepEqual(lib.applyBump(files, v.appVersion, v.appVersionCode), files);
  });

  test('the repository version files are consistent right now', () => {
    const files = {};
    for (const [k, f] of Object.entries(lib.VERSION_FILES)) files[k] = read(f);
    assert.deepEqual(lib.checkConsistency(lib.readVersions(files)), []);
  });
});

describe('release-lib: versionCode increase', () => {
  test('requires a strictly greater version and versionCode', () => {
    const prev = { version: '3.1.3', versionCode: 33 };
    assert.deepEqual(lib.checkVersionIncrease(prev, { version: '3.1.4', versionCode: 34 }), []);
    assert.match(lib.checkVersionIncrease(prev, { version: '3.1.4', versionCode: 33 }).join(), /versionCode 33 must be greater than 33/);
    assert.match(lib.checkVersionIncrease(prev, { version: '3.1.4', versionCode: 32 }).join(), /versionCode 32/);
    assert.match(lib.checkVersionIncrease(prev, { version: '3.1.3', versionCode: 34 }).join(), /Version 3\.1\.3 must be greater/);
    assert.match(lib.checkVersionIncrease(prev, { version: '3.1.2', versionCode: 34 }).join(), /Version 3\.1\.2/);
  });
});

describe('release-lib: tag validation', () => {
  test('only v<semver> tags are release tags', () => {
    for (const ok of ['v3.1.4', 'v0.0.1', 'v10.20.30']) assert.ok(lib.isReleaseTag(ok), ok);
    for (const bad of ['3.1.4', 'v3.1', 'v3.1.4-rc1', 'v03.1.4', 'V3.1.4', 'v3.1.4 ', 'refs/tags/v3.1.4', '1.0.54', 'manual-12', 'v3.1.4;rm']) {
      assert.ok(!lib.isReleaseTag(bad), bad);
      assert.throws(() => lib.versionFromTag(bad), /Invalid release tag/, bad);
    }
    assert.equal(lib.versionFromTag('v3.1.4'), '3.1.4');
    assert.equal(lib.tagForVersion('3.1.4'), 'v3.1.4');
  });

  test('latestReleaseTag ignores legacy tags and sorts numerically', () => {
    assert.equal(lib.latestReleaseTag(['1.0.54', 'v3.1.9', 'v3.1.10', 'v3.0.2', 'junk']), 'v3.1.10');
    assert.equal(lib.latestReleaseTag(['1.0.54']), null);
  });

  test('release branches are the only branches the scripts may push', () => {
    assert.equal(lib.releaseBranchFor('3.1.4'), 'release/v3.1.4');
    lib.assertSafeBranch('release/v3.1.4');
    for (const bad of ['master', 'main', 'release/v3.1', 'release/vmaster', 'feature/x', 'release/v3.1.4:refs/heads/master']) {
      assert.throws(() => lib.assertSafeBranch(bad), bad);
    }
  });
});

describe('release-lib: release eligibility', () => {
  const ok = () => ({
    tag: 'v3.1.4',
    versions: lib.readVersions(fixtureFiles('3.1.4', 34)),
    onMaster: true,
    tagExistsLocal: false,
    tagExistsRemote: false,
    releaseExists: false,
    previous: { tag: 'v3.1.3', version: '3.1.3', versionCode: 33 },
    containsPrevious: true,
  });

  test('an approved, consistent, newer commit on master is eligible', () => {
    assert.deepEqual(lib.evaluateEligibility(ok()), []);
    assert.deepEqual(lib.evaluateEligibility({ ...ok(), previous: null, containsPrevious: undefined }), []);
  });

  const refusals = [
    ['bad tag format', { tag: '3.1.4' }, /Invalid release tag/],
    ['existing local tag', { tagExistsLocal: true }, /already exists locally/],
    ['existing remote tag', { tagExistsRemote: true }, /already exists on the remote/],
    ['existing GitHub Release', { releaseExists: true }, /already exists/],
    ['commit not on master', { onMaster: false }, /not on origin\/master/],
    ['commit version differs from tag', { versions: lib.readVersions(fixtureFiles('3.1.3', 34)) }, /version 3\.1\.3, not 3\.1\.4/],
    ['inconsistent files', { versions: lib.readVersions(fixtureFiles('3.1.4', 34, { gradleCode: 33 })) }, /versionCode 33 != app\.json 34/],
    ['versionCode not increased', { versions: lib.readVersions(fixtureFiles('3.1.4', 33)) }, /versionCode 33 must be greater than 33/],
    ['version not newer', { tag: 'v3.1.3', versions: lib.readVersions(fixtureFiles('3.1.3', 34)) }, /must be greater than 3\.1\.3/],
    ['does not contain previous release', { containsPrevious: false }, /does not contain the previous release v3\.1\.3/],
  ];
  for (const [name, patch, re] of refusals) {
    test(`refuses: ${name}`, () => {
      const errors = lib.evaluateEligibility({ ...ok(), ...patch });
      assert.ok(errors.some((e) => re.test(e)), `${re} not in ${JSON.stringify(errors)}`);
    });
  }
});

// ------------------------------------------------------ static safety checks

describe('release scripts: static safety', () => {
  const sources = ['scripts/release-lib.js', 'scripts/release-git.js', 'scripts/release-prepare.js', 'scripts/release-tag.js', 'scripts/release.js'];

  test('no tag deletion, force push, clobber or push to HEAD/master', () => {
    for (const f of sources) {
      const s = read(f);
      assert.doesNotMatch(s, /'tag',\s*'-d'|tag -d|'--delete'|'-f'|'--force|\+refs\/heads|--clobber|'HEAD'\]|push origin HEAD/, f);
      assert.doesNotMatch(s, /'push',[^\]]*'master'/, f);
      assert.doesNotMatch(s, /execSync\(/, `${f} must not run commands through a shell`);
    }
    // gh is only used read-only for releases.
    assert.doesNotMatch(read('scripts/release-git.js') + read('scripts/release-tag.js'), /'release',\s*'(create|upload|delete|edit)'/);
  });

  test('npm scripts point at the new flow; the old release command is retired', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.scripts['release:prepare'], 'node scripts/release-prepare.js');
    assert.equal(pkg.scripts['release:tag'], 'node scripts/release-tag.js');
    assert.equal(pkg.scripts['release:dry'], 'node scripts/release-prepare.js --dry-run');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/release.js')], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /release:prepare/);
  });
});

describe('android-release workflow: publishing gates', () => {
  const wf = read(WORKFLOW);
  const step = (name) => {
    const start = wf.indexOf(`- name: ${name}\n`);
    assert.ok(start > 0, `missing step ${name}`);
    const next = wf.indexOf('\n      - name: ', start + 1);
    return wf.slice(start, next < 0 ? undefined : next);
  };

  test('triggers only on vX.Y.Z tags; manual runs take no release input', () => {
    assert.match(wf, /push:\n {4}tags:\n {6}- 'v\[0-9\]\+\.\[0-9\]\+\.\[0-9\]\+'\n/);
    assert.doesNotMatch(wf, /tags:\n\s+- '\*'/);
    assert.doesNotMatch(wf, /branches:/);
    assert.doesNotMatch(wf, /release_tag|inputs\./);
    assert.match(wf, /^ {2}workflow_dispatch:\n\n/m);
  });

  test('default token permission is read-only and runs are serialised per ref', () => {
    assert.match(wf, /^permissions:\n {2}contents: read\n/m);
    assert.match(wf, /concurrency:\n {2}group: android-release-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false/);
  });

  test('eligibility is verified before dependencies or signing secrets are used', () => {
    const order = ['Checkout repository', 'Verify release eligibility', 'Verify release version matches tag', 'Setup Node.js', 'Install dependencies', 'Configure release signing', 'Build lightweight APK', 'Publish APK to GitHub Release']
      .map((n) => wf.indexOf(`- name: ${n}\n`));
    assert.ok(order.every((i) => i > 0), JSON.stringify(order));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  test('eligibility step checks tag format, tag commit, master ancestry and versionCode increase', () => {
    const s = step('Verify release eligibility');
    assert.match(s, /if: startsWith\(github\.ref, 'refs\/tags\/'\)/);
    assert.match(s, /\^v\(0\|\[1-9\]\[0-9\]\*\)\\\.\(0\|\[1-9\]\[0-9\]\*\)\\\.\(0\|\[1-9\]\[0-9\]\*\)\$/);
    assert.match(s, /TAG_COMMIT" != "\$RUN_COMMIT"/);
    assert.match(s, /git fetch --no-tags origin \+refs\/heads\/master:refs\/remotes\/origin\/master/);
    assert.match(s, /git merge-base --is-ancestor "\$RUN_COMMIT" refs\/remotes\/origin\/master/);
    assert.match(s, /\(\( CODE <= PREV_CODE \)\)/);
    assert.match(s, /is not newer than the latest release/);
    assert.match(s, /does not contain the previous release/);
  });

  test('publishing happens only for pushed tags and never creates or moves tags', () => {
    const s = step('Publish APK to GitHub Release');
    assert.match(s, /if: github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/'\)/);
    assert.doesNotMatch(wf, /git tag (?!--list 'v\*' \|)|git push|git config user|gh release (delete|edit)/);
    assert.match(s, /git ls-remote --tags origin/);
    assert.match(s, /REMOTE_COMMIT" != "\$RUN_COMMIT"/);
    assert.match(s, /--verify-tag/);
    assert.doesNotMatch(s, /--target/);
    assert.match(s, /Refusing to overwrite a published APK/);
  });

  test('signing identity, package and secrets safeguards are unchanged', () => {
    assert.match(wf, /EXPECTED_SIGNING_CERT_SHA256: 9b8d9e6622c1d34613562a56f38b2158f62a3ff3d032b3e5ae3b06147ac9a324/);
    assert.match(wf, /EXPECTED_APPLICATION_ID: com\.tejas8787\.thunderwallet/);
    for (const name of ['RELEASE_KEYSTORE_BASE64', 'RELEASE_KEYSTORE_PASSWORD', 'RELEASE_KEY_ALIAS', 'RELEASE_KEY_PASSWORD']) {
      assert.match(wf, new RegExp(`${name}: \\$\\{\\{ secrets\\.${name} \\}\\}`));
    }
    assert.match(step('Verify APK signer, package and version'), /apksigner/);
    assert.match(wf, /name: Remove signing material\n\s+if: always\(\)/);
  });

  test('workflow run scripts are valid bash', () => {
    const lines = wf.split('\n');
    let buf = null; let indent = 0; const scripts = [];
    for (const line of lines) {
      const m = line.match(/^(\s*)run: \|/);
      if (m) { if (buf) scripts.push(buf.join('\n')); buf = []; indent = m[1].length; continue; }
      if (buf && line.trim() && line.search(/\S/) <= indent) { scripts.push(buf.join('\n')); buf = null; }
      if (buf) buf.push(line);
    }
    if (buf) scripts.push(buf.join('\n'));
    assert.ok(scripts.length >= 8);
    for (const s of scripts) {
      const r = spawnSync('bash', ['-n'], { input: s, encoding: 'utf8' });
      assert.equal(r.status, 0, `${r.stderr}\n${s}`);
    }
  });
});

// -------------------------------------------------- end-to-end in temp repos

describe('release flow end-to-end (temporary repositories)', () => {
  let tmp;
  before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-release-flow-')); });
  after(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); });

  let n = 0;
  const git = (cwd, args) => execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const tryGit = (cwd, args) => spawnSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' });
  const writeFiles = (dir, files) => {
    for (const [k, f] of Object.entries(lib.VERSION_FILES)) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), files[k]);
    }
  };
  const runScript = (cwd, script, args = []) => {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { cwd, env: GIT_ENV, encoding: 'utf8' });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const remoteRefs = (bare) => git(bare, ['for-each-ref', '--format=%(refname) %(objectname)']);

  /** A repo at 3.1.3/33 with v3.1.3 released, plus a bare origin. */
  function setup() {
    n += 1;
    const dir = path.join(tmp, String(n));
    const bare = path.join(dir, 'origin.git');
    const work = path.join(dir, 'work');
    fs.mkdirSync(work, { recursive: true });
    git(dir, ['init', '--bare', '-q', '-b', 'master', bare]);
    git(work, ['init', '-q', '-b', 'master']);
    writeFiles(work, fixtureFiles('3.1.3', 33));
    git(work, ['add', '.']);
    git(work, ['commit', '-q', '-m', 'chore: bump version 3.1.2 → 3.1.3']);
    git(work, ['tag', '-a', 'v3.1.3', '-m', 'Thunder Wallet v3.1.3']);
    git(work, ['remote', 'add', 'origin', bare]);
    git(work, ['push', '-q', 'origin', 'master', 'refs/tags/v3.1.3']);
    fs.writeFileSync(path.join(work, 'feature.txt'), 'merged feature\n');
    git(work, ['add', '.']);
    git(work, ['commit', '-q', '-m', 'feat: something users want']);
    git(work, ['push', '-q', 'origin', 'master']);
    return { work, bare };
  }

  /** Simulates the reviewed PR being merged on GitHub. */
  function mergeReleaseBranch({ work }, branch) {
    git(work, ['switch', '-q', 'master']);
    git(work, ['merge', '-q', '--ff-only', branch]);
    git(work, ['push', '-q', 'origin', 'master']);
  }

  test('prepare --dry-run changes nothing', () => {
    const r = setup();
    const before = [remoteRefs(r.bare), git(r.work, ['rev-parse', 'HEAD']), git(r.work, ['branch', '--list'])];
    const res = runScript(r.work, 'release-prepare.js', ['--dry-run']);
    assert.equal(res.status, 0, res.out);
    assert.match(res.out, /3\.1\.3 → 3\.1\.4/);
    assert.match(res.out, /33 → 34/);
    assert.deepEqual([remoteRefs(r.bare), git(r.work, ['rev-parse', 'HEAD']), git(r.work, ['branch', '--list'])], before);
  });

  test('prepare pushes only release/vX.Y.Z; master and tags are untouched', () => {
    const r = setup();
    const masterBefore = git(r.bare, ['rev-parse', 'refs/heads/master']);
    const res = runScript(r.work, 'release-prepare.js', ['--no-pr']);
    assert.equal(res.status, 0, res.out);

    assert.equal(git(r.bare, ['rev-parse', 'refs/heads/master']), masterBefore);
    assert.deepEqual(git(r.bare, ['tag', '--list']).split('\n'), ['v3.1.3']);
    assert.deepEqual(git(r.work, ['tag', '--list']).split('\n'), ['v3.1.3']);

    const tip = git(r.bare, ['rev-parse', 'refs/heads/release/v3.1.4']);
    assert.equal(git(r.bare, ['rev-parse', `${tip}^`]), masterBefore);
    assert.deepEqual(git(r.bare, ['diff', '--name-only', masterBefore, tip]).split('\n').sort(),
      ['android/app/build.gradle', 'app.json', 'package-lock.json', 'package.json']);
    assert.match(git(r.bare, ['log', '-1', '--format=%s', tip]), /^chore: bump version 3\.1\.3 → 3\.1\.4, versionCode 33 → 34$/);
    const files = {};
    for (const [k, f] of Object.entries(lib.VERSION_FILES)) files[k] = git(r.bare, ['show', `${tip}:${f}`]) + '\n';
    assert.deepEqual(files, fixtureFiles('3.1.4', 34));
  });

  test('prepare --no-push commits locally only', () => {
    const r = setup();
    const refs = remoteRefs(r.bare);
    const res = runScript(r.work, 'release-prepare.js', ['minor', '--no-push']);
    assert.equal(res.status, 0, res.out);
    assert.equal(remoteRefs(r.bare), refs);
    assert.equal(git(r.work, ['rev-parse', '--abbrev-ref', 'HEAD']), 'release/v3.2.0');
  });

  test('prepare refuses a dirty tree, existing tags/branches and inconsistent master', () => {
    const r = setup();
    fs.writeFileSync(path.join(r.work, 'feature.txt'), 'uncommitted\n');
    assert.match(runScript(r.work, 'release-prepare.js', ['--no-pr']).out, /not clean/);
    git(r.work, ['checkout', '-q', '--', 'feature.txt']);

    git(r.work, ['tag', 'v3.1.4']);
    let res = runScript(r.work, 'release-prepare.js', ['--no-pr']);
    assert.equal(res.status, 1);
    assert.match(res.out, /Tag v3\.1\.4 already exists locally/);
    assert.equal(git(r.work, ['rev-parse', 'v3.1.4']), git(r.work, ['rev-parse', 'HEAD']), 'existing tag must be left alone');

    res = runScript(r.work, 'release-prepare.js', ['3.1.5', '--no-pr']);
    assert.equal(res.status, 0, res.out);
    git(r.work, ['switch', '-q', 'master']);
    res = runScript(r.work, 'release-prepare.js', ['3.1.5', '--no-pr']);
    assert.equal(res.status, 1);
    assert.match(res.out, /Branch release\/v3\.1\.5 already exists locally/);
    assert.match(res.out, /Branch release\/v3\.1\.5 already exists on origin/);

    // A remote tag that is not present locally.
    const other = path.join(path.dirname(r.work), 'other');
    git(path.dirname(r.work), ['clone', '-q', r.bare, other]);
    git(other, ['tag', 'v3.1.6']);
    git(other, ['push', '-q', 'origin', 'refs/tags/v3.1.6']);
    res = runScript(r.work, 'release-prepare.js', ['3.1.6', '--no-pr']);
    assert.match(res.out, /Tag v3\.1\.6 already exists on origin/);

    writeFiles(other, fixtureFiles('3.1.3', 33, { gradleCode: 30 }));
    git(other, ['commit', '-qam', 'break gradle']);
    git(other, ['push', '-q', 'origin', 'master']);
    res = runScript(r.work, 'release-prepare.js', ['3.1.7', '--no-pr']);
    assert.equal(res.status, 1);
    assert.match(res.out, /disagree/);
  });

  test('tag refuses before the PR is merged, then tags the merged commit only with --yes', () => {
    const r = setup();
    assert.equal(runScript(r.work, 'release-prepare.js', ['--no-pr']).status, 0);

    let res = runScript(r.work, 'release-tag.js', ['3.1.4', '--yes']);
    assert.equal(res.status, 1);
    assert.match(res.out, /version 3\.1\.3, not 3\.1\.4/);

    // The unmerged release branch commit is not on master.
    const branchTip = git(r.work, ['rev-parse', 'release/v3.1.4']);
    res = runScript(r.work, 'release-tag.js', ['3.1.4', '--sha', branchTip, '--yes']);
    assert.equal(res.status, 1);
    assert.match(res.out, /not on origin\/master/);
    assert.equal(git(r.bare, ['tag', '--list']), 'v3.1.3');

    mergeReleaseBranch(r, 'release/v3.1.4');
    const merged = git(r.bare, ['rev-parse', 'refs/heads/master']);

    res = runScript(r.work, 'release-tag.js', ['3.1.4']);
    assert.equal(res.status, 0, res.out);
    assert.match(res.out, /All checks passed\. Nothing was created/);
    assert.equal(git(r.bare, ['tag', '--list']), 'v3.1.3');
    assert.equal(tryGit(r.work, ['rev-parse', '-q', '--verify', 'refs/tags/v3.1.4']).status, 1);

    const masterBefore = remoteRefs(r.bare).split('\n').find((l) => l.startsWith('refs/heads/master '));
    res = runScript(r.work, 'release-tag.js', ['v3.1.4', '--yes']);
    assert.equal(res.status, 0, res.out);
    assert.equal(git(r.bare, ['cat-file', '-t', 'refs/tags/v3.1.4']), 'tag', 'annotated tag');
    assert.equal(git(r.bare, ['rev-parse', 'refs/tags/v3.1.4^{commit}']), merged);
    assert.ok(remoteRefs(r.bare).includes(masterBefore), 'master unchanged by tagging');

    // Running again refuses and leaves the tag exactly where it is.
    const tagObj = git(r.bare, ['rev-parse', 'refs/tags/v3.1.4']);
    res = runScript(r.work, 'release-tag.js', ['3.1.4', '--yes']);
    assert.equal(res.status, 1);
    assert.match(res.out, /Tag v3\.1\.4 already exists locally/);
    assert.match(res.out, /Tag v3\.1\.4 already exists on the remote/);
    assert.equal(git(r.bare, ['rev-parse', 'refs/tags/v3.1.4']), tagObj);
  });

  test('tag refuses a remote tag that does not exist locally, and never fetches it over local state', () => {
    const r = setup();
    assert.equal(runScript(r.work, 'release-prepare.js', ['--no-pr']).status, 0);
    mergeReleaseBranch(r, 'release/v3.1.4');
    const other = path.join(path.dirname(r.work), 'other');
    git(path.dirname(r.work), ['clone', '-q', r.bare, other]);
    git(other, ['tag', 'v3.1.4', 'HEAD~1']);
    git(other, ['push', '-q', 'origin', 'refs/tags/v3.1.4']);

    const res = runScript(r.work, 'release-tag.js', ['3.1.4', '--yes']);
    assert.equal(res.status, 1);
    assert.match(res.out, /already exists on the remote/);
    assert.equal(tryGit(r.work, ['rev-parse', '-q', '--verify', 'refs/tags/v3.1.4']).status, 1);
  });

  test('tag refuses a versionCode that did not increase', () => {
    const r = setup();
    writeFiles(r.work, fixtureFiles('3.1.4', 33));
    git(r.work, ['commit', '-qam', 'bump name only']);
    git(r.work, ['push', '-q', 'origin', 'master']);
    const res = runScript(r.work, 'release-tag.js', ['3.1.4', '--yes']);
    assert.equal(res.status, 1);
    assert.match(res.out, /versionCode 33 must be greater than 33/);
    assert.equal(git(r.bare, ['tag', '--list']), 'v3.1.3');
  });

  test('tag rejects malformed input before touching git', () => {
    const r = setup();
    for (const args of [[], ['3.1'], ['v3.1.4-rc1'], ['3.1.4', '--sha', 'HEAD'], ['3.1.4', '--remote', 'a b'], ['3.1.4', '--force']]) {
      const res = runScript(r.work, 'release-tag.js', args);
      assert.equal(res.status, 1, args.join(' '));
    }
    assert.equal(git(r.bare, ['tag', '--list']), 'v3.1.3');
  });
});
