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

// Helpers to read the workflow as text, split by job and by step.
function wfJobs(wf) {
  const body = wf.slice(wf.indexOf('\njobs:\n') + 7);
  const jobs = {};
  const re = /^ {2}([A-Za-z0-9_-]+):\n/gm;
  const marks = [...body.matchAll(re)];
  marks.forEach((m, i) => { jobs[m[1]] = body.slice(m.index, i + 1 < marks.length ? marks[i + 1].index : undefined); });
  return jobs;
}
function wfStep(text, name) {
  const start = text.indexOf(`- name: ${name}\n`);
  assert.ok(start >= 0, `missing step ${name}`);
  const next = text.indexOf('\n      - name: ', start + 1);
  return text.slice(start, next < 0 ? undefined : next);
}
function wfRunScript(text, name) {
  const lines = wfStep(text, name).split('\n');
  const i = lines.findIndex((l) => /^\s*run: \|/.test(l));
  assert.ok(i >= 0, `no run script in ${name}`);
  const indent = lines[i].search(/\S/);
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (l.trim() && l.search(/\S/) <= indent) break;
    out.push(l.slice(indent + 2));
  }
  return out.join('\n');
}

describe('android-release workflow: jobs, tokens and publishing gates', () => {
  const wf = read(WORKFLOW);
  const jobs = wfJobs(wf);
  const build = jobs['build-release-apk'];
  const upgrade = jobs['upgrade-install-test'];
  const publish = jobs['publish-release'];

  test('exactly three jobs: build, update test and publish', () => {
    assert.deepEqual(Object.keys(jobs), ['build-release-apk', 'upgrade-install-test', 'publish-release']);
  });

  test('triggers only on vX.Y.Z tags; manual runs take no release input', () => {
    assert.match(wf, /push:\n {4}tags:\n {6}- 'v\[0-9\]\+\.\[0-9\]\+\.\[0-9\]\+'\n/);
    assert.doesNotMatch(wf, /tags:\n\s+- '\*'/);
    assert.doesNotMatch(wf, /branches:/);
    assert.doesNotMatch(wf, /release_tag|inputs\./);
    assert.match(wf, /^ {2}workflow_dispatch:\n\n/m);
    assert.match(wf, /concurrency:\n {2}group: android-release-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false/);
  });

  test('token permissions: read by default, read in build, write only in publish', () => {
    assert.match(wf, /^permissions:\n {2}contents: read\n\n/m);
    assert.match(build, /\n {4}permissions:\n {6}contents: read\n\n/);
    assert.match(publish, /\n {4}permissions:\n {6}contents: write\n\n/);
    const code = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    assert.equal((code.match(/: write\b/g) || []).length, 1, 'only one write scope in the whole workflow');
    assert.doesNotMatch(wf, /write-all|read-all|id-token|actions: write|packages: write/);
  });

  test('build checkout does not persist the token; publish has no checkout', () => {
    assert.match(wfStep(build, 'Checkout repository'), /fetch-depth: 0\n\s+# [^\n]*\n\s+persist-credentials: false/);
    assert.equal((wf.match(/actions\/checkout@/g) || []).length, 1);
    assert.doesNotMatch(publish, /actions\/checkout|actions\/cache|setup-node|setup-java/);
  });

  test('publish job never runs project code and never sees signing secrets', () => {
    assert.doesNotMatch(publish, /\bnpm\b|\bnpx\b|\bnode\b|gradlew|\byarn\b|\.\/|bash scripts|scripts\/|require\(/);
    assert.doesNotMatch(publish, /RELEASE_KEY|keystore/i);
    assert.doesNotMatch(publish, /git (tag|push|fetch|clone|config)/);
    for (const name of ['RELEASE_KEYSTORE_BASE64', 'RELEASE_KEYSTORE_PASSWORD', 'RELEASE_KEY_ALIAS', 'RELEASE_KEY_PASSWORD']) {
      assert.match(build, new RegExp(`${name}: \\$\\{\\{ secrets\\.${name} \\}\\}`));
    }
    // GITHUB_TOKEN is handed only to the two GitHub API steps of the publish job.
    assert.doesNotMatch(build, /GITHUB_TOKEN|GH_TOKEN|github\.token/);
    assert.equal((publish.match(/GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/g) || []).length, 2);
  });

  test('publish runs only after build and a passing update test, only for pushed tags', () => {
    assert.match(publish, /\n {4}needs: \[build-release-apk, upgrade-install-test\]\n {4}if: github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/'\)\n/);
    // No status function (always(), failure(), cancelled()) may let publish run after a failed test.
    assert.doesNotMatch(publish.split('\n    steps:')[0], /always\(\)|failure\(\)|cancelled\(\)|!cancelled/);
    assert.doesNotMatch(build, /Publish APK|gh release/);
  });

  test('build uploads only the APK and exports its hash and versions', () => {
    const upload = wfStep(build, 'Upload APK artifact');
    assert.match(upload, /name: thunder-wallet-release-apk\n\s+path: release\/\*\.apk\n\s+if-no-files-found: error/);
    assert.match(build, /- name: Prepare APK asset[\s\S]*mkdir -p release\n\s+cp android\/app\/build\/outputs\/apk\/release\/app-release\.apk "release\/\$\{APK_NAME\}"/);
    for (const out of ['commit', 'tag', 'apk_name', 'apk_sha256', 'version_code', 'version_name']) {
      assert.match(build, new RegExp(`\\n {6}${out}: \\$\\{\\{ steps\\.\\w+\\.outputs\\.${out} \\}\\}`), out);
      assert.match(publish, new RegExp(`: \\$\\{\\{ needs\\.build-release-apk\\.outputs\\.${out} \\}\\}`), out);
    }
    assert.match(wfStep(publish, 'Download APK artifact'), /actions\/download-artifact@[0-9a-f]{40} # v8\.0\.2\n\s+with:\n\s+name: thunder-wallet-release-apk\n\s+path: release/);
  });

  test('eligibility runs on every run, before dependencies or secrets', () => {
    const s = wfStep(build, 'Verify release eligibility');
    assert.doesNotMatch(s, /\n\s+if:/, 'must not be skipped for manual runs');
    const order = ['Checkout repository', 'Verify release eligibility', 'Verify release version matches tag', 'Setup Node.js', 'Install dependencies', 'Configure release signing', 'Build lightweight APK', 'Upload APK artifact', 'Remove signing material']
      .map((n) => build.indexOf(`- name: ${n}\n`));
    assert.ok(order.every((i) => i > 0), JSON.stringify(order));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    const script = wfRunScript(build, 'Verify release eligibility');
    assert.ok(script.indexOf('merge-base --is-ancestor "$RUN_COMMIT"') < script.indexOf('refs/tags/*'), 'master check comes before the tag-only branch');
  });

  test('publish steps keep the overwrite refusal and --verify-tag', () => {
    const s = wfStep(publish, 'Publish APK to GitHub Release');
    assert.match(s, /Refusing to overwrite a published APK/);
    assert.match(s, /--verify-tag/);
    assert.doesNotMatch(s, /--target|--clobber/);
  });

  test('signing identity, package and cleanup safeguards are unchanged', () => {
    assert.equal((wf.match(/EXPECTED_SIGNING_CERT_SHA256: 9b8d9e6622c1d34613562a56f38b2158f62a3ff3d032b3e5ae3b06147ac9a324\n/g) || []).length, 2);
    assert.equal((wf.match(/EXPECTED_APPLICATION_ID: com\.tejas8787\.thunderwallet\n/g) || []).length, 3);
    assert.match(wfStep(build, 'Verify APK signer, package and version'), /apksigner/);
    assert.match(build, /name: Remove signing material\n\s+if: always\(\)/);
    assert.ok(build.indexOf('- name: Remove signing material') > build.indexOf('- name: Upload APK artifact'));
  });

  test('update test: read-only, no signing secrets, real in-place update of a published release', () => {
    assert.match(upgrade, /\n {4}needs: build-release-apk\n/);
    assert.doesNotMatch(upgrade.split('\n    steps:')[0], /\n {4}if:/, 'must run for tag and manual builds');
    assert.match(upgrade, /\n {4}permissions:\n {6}contents: read\n\n/);
    assert.doesNotMatch(upgrade, /RELEASE_KEY|keystore|secrets\.(?!GITHUB_TOKEN)/i);
    assert.doesNotMatch(upgrade, /actions\/checkout|gradlew|\bnpm\b/);
    assert.doesNotMatch(upgrade, /uninstall|pm clear|gh release (create|upload|delete|edit)/);
    assert.match(upgrade, /gh release download "\$PREV"/);
    assert.match(upgrade, /adb install "\$PREV_APK"/);
    assert.match(upgrade, /adb install -r "\$NEW_APK"/);
    assert.match(upgrade, /firstInstallTime changed/);
    assert.match(upgrade, /App data files lost in the update/);
    assert.match(upgrade, /reactivecircus\/android-emulator-runner@[0-9a-f]{40} # v/);    // The script runs with pipefail: a reader that stops early (grep -q, grep -m, head)
    // kills the writer with SIGPIPE (exit 141) and fails or skips a check.
    const script = upgrade.split("<<'SCRIPT'")[1].split('\n          SCRIPT')[0];
    assert.match(script, /set -euo pipefail/);
    assert.doesNotMatch(script, /\|\s*(grep\s+-[a-zA-Z]*[qm]|head\b)/);
  });

  test('all workflow run scripts are valid bash', () => {
    const lines = wf.split('\n');
    let buf = null; let indent = 0; const scripts = [];
    for (const line of lines) {
      const m = line.match(/^(\s*)run: \|/);
      if (m) { if (buf) scripts.push(buf.join('\n')); buf = []; indent = m[1].length; continue; }
      if (buf && line.trim() && line.search(/\S/) <= indent) { scripts.push(buf.join('\n')); buf = null; }
      if (buf) buf.push(line);
    }
    if (buf) scripts.push(buf.join('\n'));
    assert.ok(scripts.length >= 11, String(scripts.length));
    for (const s of scripts) {
      const r = spawnSync('bash', ['-n'], { input: s, encoding: 'utf8' });
      assert.equal(r.status, 0, `${r.stderr}\n${s}`);
    }
  });
});

// The workflow's own bash, executed against temp repos and stub tools.
describe('android-release workflow: scripts executed', () => {
  const wf = read(WORKFLOW);
  const jobs = wfJobs(wf);
  let tmp;
  before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-release-wf-')); });
  after(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); });
  const git = (cwd, args) => execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const bash = (script, cwd, env) => {
    const r = spawnSync('bash', ['-c', script], { cwd, env: { ...GIT_ENV, ...env }, encoding: 'utf8' });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const writeVersion = (dir, version, code) => {
    const files = fixtureFiles(version, code);
    for (const [k, f] of Object.entries(lib.VERSION_FILES)) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), files[k]);
    }
  };

  describe('eligibility (tag and manual runs)', () => {
    let runner; let main; let side; let bumped;
    const eligibility = wfRunScript(jobs['build-release-apk'], 'Verify release eligibility');
    const run = (ref, sha) => {
      const output = path.join(runner, '..', 'gh-output');
      fs.writeFileSync(output, '');
      git(runner, ['checkout', '-q', '--detach', sha]);
      const r = bash(eligibility, runner, {
        GITHUB_REF: ref, GITHUB_REF_NAME: ref.replace(/^refs\/(heads|tags)\//, ''), GITHUB_SHA: sha, GITHUB_OUTPUT: output,
      });
      return { ...r, output: fs.readFileSync(output, 'utf8') };
    };

    before(() => {
      const dir = path.join(tmp, 'elig');
      const work = path.join(dir, 'work');
      fs.mkdirSync(work, { recursive: true });
      git(dir, ['init', '--bare', '-q', '-b', 'master', 'origin.git']);
      git(work, ['init', '-q', '-b', 'master']);
      writeVersion(work, '3.1.3', 33);
      git(work, ['add', '.']);
      git(work, ['commit', '-qm', '3.1.3']);
      git(work, ['tag', '-a', 'v3.1.3', '-m', 'v3.1.3']);
      writeVersion(work, '3.1.4', 34);
      git(work, ['commit', '-qam', '3.1.4']);
      bumped = git(work, ['rev-parse', 'HEAD']);
      git(work, ['tag', '-a', 'v3.1.4', '-m', 'v3.1.4']);
      git(work, ['switch', '-qc', 'feature']);
      fs.writeFileSync(path.join(work, 'x.txt'), 'unreviewed\n');
      git(work, ['add', '.']);
      git(work, ['commit', '-qm', 'unreviewed']);
      side = git(work, ['rev-parse', 'HEAD']);
      git(work, ['push', '-q', path.join(dir, 'origin.git'), 'master', 'feature', '--tags']);
      main = bumped;
      // Like actions/checkout with fetch-depth 0: all branches and tags.
      runner = path.join(dir, 'runner');
      git(dir, ['clone', '-q', 'origin.git', 'runner']);
    });

    test('manual run on a master commit builds (artifact only) and exports the commit', () => {
      const r = run('refs/heads/master', main);
      assert.equal(r.status, 0, r.out);
      assert.match(r.out, /APK artifact only, nothing is published/);
      assert.equal(r.output.trim(), `commit=${main}`);
    });

    test('manual run on an unmerged branch is refused before anything is built', () => {
      const r = run('refs/heads/feature', side);
      assert.equal(r.status, 1, r.out);
      assert.match(r.out, /is not on master/);
      assert.equal(r.output, '');
    });

    test('manual run fails closed when origin/master is missing', () => {
      git(runner, ['update-ref', '-d', 'refs/remotes/origin/master']);
      try {
        const r = run('refs/heads/master', main);
        assert.equal(r.status, 1);
        assert.match(r.out, /origin\/master is not available/);
      } finally {
        git(runner, ['update-ref', 'refs/remotes/origin/master', main]);
      }
    });

    test('tag run on a merged, newer commit is eligible', () => {
      const r = run('refs/tags/v3.1.4', main);
      assert.equal(r.status, 0, r.out);
      assert.match(r.out, /Release eligibility verified: v3\.1\.4 at [0-9a-f]{40} \(previous: v3\.1\.3, versionCode 34\)/);
    });

    test('tag run on an unmerged commit is refused', () => {
      git(runner, ['tag', 'v3.1.5', side]);
      try {
        const r = run('refs/tags/v3.1.5', side);
        assert.equal(r.status, 1);
        assert.match(r.out, /is not on master/);
      } finally {
        execFileSync('git', ['tag', '-d', 'v3.1.5'], { cwd: runner, env: GIT_ENV, stdio: 'ignore' }); // temp repo only
      }
    });

    test('tag run whose tag points elsewhere is refused', () => {
      const first = git(runner, ['rev-parse', 'v3.1.3^{commit}']);
      const r = run('refs/tags/v3.1.4', first);
      assert.equal(r.status, 1);
      assert.match(r.out, /points at/);
    });

    test('tag run for an older version is refused', () => {
      const first = git(runner, ['rev-parse', 'v3.1.3^{commit}']);
      git(runner, ['tag', 'v3.1.2', first]);
      try {
        const r = run('refs/tags/v3.1.2', first);
        assert.equal(r.status, 1);
        assert.match(r.out, /v3\.1\.2 is not newer than the latest release v3\.1\.4/);
      } finally {
        execFileSync('git', ['tag', '-d', 'v3.1.2'], { cwd: runner, env: GIT_ENV, stdio: 'ignore' }); // temp repo only
      }
    });
  });

  describe('publish: artifact verification', () => {
    const script = wfRunScript(jobs['publish-release'], 'Verify APK artifact');
    const CERT = '9b8d9e6622c1d34613562a56f38b2158f62a3ff3d032b3e5ae3b06147ac9a324';
    let n = 0;

    function setup({ signer = CERT, pkg = 'com.tejas8787.thunderwallet', code = '34', name = '3.1.4', extraFile = false } = {}) {
      n += 1;
      const dir = path.join(tmp, `artifact-${n}`);
      const tools = path.join(dir, 'sdk', 'build-tools', '35.0.0');
      fs.mkdirSync(tools, { recursive: true });
      fs.mkdirSync(path.join(dir, 'release'));
      fs.writeFileSync(path.join(tools, 'apksigner'), `#!/bin/sh\n[ "$2" = "--print-certs" ] && echo "Signer #1 certificate SHA-256 digest: ${signer}"\nexit 0\n`, { mode: 0o755 });
      fs.writeFileSync(path.join(tools, 'aapt2'), `#!/bin/sh\necho "package: name='${pkg}' versionCode='${code}' versionName='${name}' platformBuildVersionName='15'"\n`, { mode: 0o755 });
      const apk = path.join(dir, 'release', 'thunder-wallet-v3.1.4.apk');
      fs.writeFileSync(apk, 'fake apk bytes');
      if (extraFile) fs.writeFileSync(path.join(dir, 'release', 'keystore.properties'), 'x');
      const sha = execFileSync('sha256sum', [apk], { encoding: 'utf8' }).split(' ')[0];
      return { dir, sha };
    }
    const env = (dir, sha, over = {}) => ({
      ANDROID_HOME: path.join(dir, 'sdk'),
      GITHUB_REF_NAME: 'v3.1.4',
      EXPECTED_SIGNING_CERT_SHA256: CERT,
      EXPECTED_APPLICATION_ID: 'com.tejas8787.thunderwallet',
      BUILT_COMMIT: 'a'.repeat(40),
      TAG_NAME: 'v3.1.4',
      APK_NAME: 'thunder-wallet-v3.1.4.apk',
      APK_SHA256: sha,
      VERSION_CODE: '34',
      VERSION_NAME: '3.1.4',
      ...over,
    });

    test('accepts the APK the build job produced', () => {
      const { dir, sha } = setup();
      const r = bash(script, dir, env(dir, sha));
      assert.equal(r.status, 0, r.out);
      assert.match(r.out, /Artifact verified/);
    });

    const refusals = [
      ['hash differs from the build output', {}, { APK_SHA256: '0'.repeat(64) }, /differs from the built APK/],
      ['extra file in the artifact', { extraFile: true }, {}, /must contain only/],
      ['tag output differs from this run', {}, { TAG_NAME: 'v3.1.5', APK_NAME: 'thunder-wallet-v3.1.5.apk', VERSION_NAME: '3.1.5' }, /does not match this tag run/],
      ['missing commit output', {}, { BUILT_COMMIT: '' }, /did not report the verified commit/],
      ['unexpected APK name', {}, { APK_NAME: 'other.apk' }, /do not match/],
      ['wrong signer', { signer: 'f'.repeat(64) }, {}, /do not match the established certificate/],
      ['wrong package', { pkg: 'com.example.other' }, {}, /Package com\.example\.other/],
      ['versionCode differs', { code: '33' }, {}, /versionCode 33 != built 34/],
      ['versionName differs', { name: '3.1.3' }, {}, /versionName 3\.1\.3 != built 3\.1\.4/],
    ];
    for (const [label, opts, over, re] of refusals) {
      test(`refuses: ${label}`, () => {
        const { dir, sha } = setup(opts);
        const r = bash(script, dir, env(dir, sha, over));
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, re);
      });
    }
  });

  describe('publish: tag and commit re-verified on GitHub', () => {
    const script = wfRunScript(jobs['publish-release'], 'Verify tag and commit on GitHub');
    const COMMIT = 'c'.repeat(40);
    function stubGh({ ref = `commit ${COMMIT}`, tagObj = `commit ${COMMIT}`, status = 'ahead', fail = false } = {}) {
      const dir = fs.mkdtempSync(path.join(tmp, 'gh-'));
      fs.writeFileSync(path.join(dir, 'gh'), [
        '#!/bin/sh',
        fail ? 'echo "HTTP 404" >&2; exit 1' : '',
        'case "$2" in',
        `  */git/ref/tags/*) echo "${ref}" ;;`,
        `  */git/tags/*) echo "${tagObj}" ;;`,
        `  */compare/*) echo "${status}" ;;`,
        '  *) exit 9 ;;',
        'esac',
      ].join('\n'), { mode: 0o755 });
      return dir;
    }
    const runWith = (gh) => bash(script, tmp, {
      PATH: `${gh}:${process.env.PATH}`, GITHUB_REPOSITORY: 'owner/repo', TAG_NAME: 'v3.1.4', BUILT_COMMIT: COMMIT,
    });

    test('accepts a lightweight or annotated tag on the built commit that is on master', () => {
      for (const opts of [{}, { ref: `tag ${'d'.repeat(40)}` }, { status: 'identical' }]) {
        const r = runWith(stubGh(opts));
        assert.equal(r.status, 0, r.out);
      }
    });

    const refusals = [
      ['tag moved to another commit', { ref: `commit ${'e'.repeat(40)}` }, /not the built commit/],
      ['annotated tag peels to another commit', { ref: `tag ${'d'.repeat(40)}`, tagObj: `commit ${'e'.repeat(40)}` }, /not the built commit/],
      ['commit no longer on master', { status: 'diverged' }, /no longer on master/],
      ['commit ahead of master', { status: 'behind' }, /no longer on master/],
      ['GitHub API failure', { fail: true }, /Could not read tag v3\.1\.4 from GitHub\. Not publishing/],
    ];
    for (const [label, opts, re] of refusals) {
      test(`refuses: ${label}`, () => {
        const r = runWith(stubGh(opts));
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, re);
      });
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
