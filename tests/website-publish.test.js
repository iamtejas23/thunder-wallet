const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const code = read('.github/workflows/website-publish.yml').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const [buildJob, publishJob] = code.split('\n  publish:\n');
const python = (src) => {
  const r = spawnSync('python3', ['-B', '-c', `import sys, json\nsys.path.insert(0, 'scripts/website')\n${src}`], { cwd: ROOT, encoding: 'utf8' });
  return { status: r.status, out: r.stdout.trim(), err: r.stderr };
};

describe('website publish workflow', () => {
  test('runs after a published release, on website changes on master, or by hand; never for pull requests', () => {
    assert.match(code, /workflow_run:\n {4}workflows: \['Android Release APK'\]\n {4}types: \[completed\]/);
    assert.equal(read('.github/workflows/android-release.yml').match(/^name: (.*)$/m)[1], 'Android Release APK');
    assert.match(code, /push:\n {4}branches: \[master\]\n {4}paths:/);
    assert.doesNotMatch(code, /pull_request/);
    assert.match(buildJob, /workflow_run\.conclusion == 'success' && github\.event\.workflow_run\.event == 'push'/);
    assert.match(buildJob, /ref: master\n\s+persist-credentials: false/);
  });

  test('only the last job can publish, it runs no project code, and nothing can write to the repository', () => {
    assert.doesNotMatch(code, /contents: write|git (push|commit|tag)|write-all|RELEASE_/);
    assert.doesNotMatch(buildJob, /: write\b/);
    assert.match(publishJob, /permissions:\n {6}pages: write\n {6}id-token: write\n/);
    assert.doesNotMatch(publishJob, /run:|checkout/);
  });

  test('does nothing until the Pages setting is switched, and validates before uploading', () => {
    assert.match(publishJob, /if: needs\.build\.outputs\.enabled == 'true'/);
    assert.match(buildJob, /if: steps\.mode\.outputs\.enabled == 'true'\n\s+uses: actions\/upload-pages-artifact/);
    const order = ['fetch_release.py', 'build_site.py', 'validate_site.py', 'upload-pages-artifact'].map((s) => buildJob.indexOf(s));
    assert.ok(order.every((n) => n > 0));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  test('every action is pinned to a full commit SHA', () => {
    for (const [, u] of code.matchAll(/uses: (\S+)/g)) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, u);
  });
});

describe('release details for the website', () => {
  const rel = (tag, extra = {}) => ({
    tag_name: tag, draft: false, prerelease: false, published_at: '2027-01-05T23:10:00Z',
    assets: [{ name: `thunder-wallet-${tag}.apk`, state: 'uploaded', size: 52014167, digest: `sha256:${'a'.repeat(64)}` }], ...extra,
  });
  const details = (list) => python(`import fetch_release\nprint(json.dumps(fetch_release.details(json.loads(${JSON.stringify(JSON.stringify(list))}))))`);

  test('picks the newest real release by number and the one before it', () => {
    const r = details([rel('v3.9.0'), rel('v3.10.0'), rel('v4.0.0', { draft: true }), rel('v4.1.0', { prerelease: true }), rel('nightly')]);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(JSON.parse(r.out), { version: '3.10.0', previous: '3.9.0', date: '2027-01-05', sha256: 'a'.repeat(64), size: '52.0 MB' });
  });

  test('stops when the newest release has no finished APK', () => {
    assert.notEqual(details([rel('v3.9.0'), rel('v3.10.0', { assets: [] })]).status, 0);
    assert.notEqual(details([]).status, 0);
  });

  test('release notes are escaped, and a version without notes still builds', () => {
    const r = python(`import build_site, pathlib, tempfile
d = pathlib.Path(tempfile.mkdtemp()); (d / 'release-notes').mkdir()
(d / 'release-notes/9.9.9.md').write_text('- **New:** a < b\\n- Two\\n\\nLast <script>')
build_site.ROOT = d
print(build_site.notes_html('9.9.9')); print(build_site.notes_html('1.0.0'))`);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /<li><strong>New:<\/strong> a &lt; b<\/li>\s+<li>Two<\/li>\s+<\/ul>\s+<p>Last &lt;script&gt;<\/p>/);
    assert.match(r.out, /See the release notes on GitHub/);
  });

  test('the version in app.json has release notes', () => {
    const { version } = JSON.parse(read('app.json')).expo;
    const file = path.join(ROOT, 'release-notes', `${version}.md`);
    assert.ok(fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim(), `Add release-notes/${version}.md with a few "What is new" lines.`);
  });
});
