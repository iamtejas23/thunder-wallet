/**
 * The website SEO workflow must stay least-privilege and dependency-free:
 * read-only token, no secrets, no deploy, pinned actions, only runs when
 * website files change, and it rebuilds docs/ and runs the SEO validator.
 * The validator itself must pass on the committed site.
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('./setup');

const WORKFLOW = '.github/workflows/website-seo.yml';
const wf = fs.readFileSync(path.join(ROOT, WORKFLOW), 'utf8');
const code = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

describe('website SEO workflow', () => {
  test('runs on PRs into master and pushes to master, only for website files', () => {
    const paths = "    paths:\n      - 'docs/**'\n      - 'scripts/website/**'\n      - '.github/workflows/website-seo.yml'\n";
    assert.ok(code.includes(`  pull_request:\n    branches: [master]\n${paths}`));
    assert.ok(code.includes(`  push:\n    branches: [master]\n${paths}`));
    assert.doesNotMatch(code, /pull_request_target|workflow_run|schedule:|tags:/);
  });

  test('read-only token, no secrets, no deploy', () => {
    assert.match(code, /^permissions:\n {2}contents: read\n/m);
    assert.equal((code.match(/permissions:/g) || []).length, 1);
    assert.doesNotMatch(code, /: write\b|write-all|secrets\.|GITHUB_TOKEN|github\.token|RELEASE_/);
    assert.doesNotMatch(code, /deploy-pages|upload-pages-artifact|git push|git commit|git tag|gh release|curl |wget |pip install|npm /i);
    assert.match(code, /persist-credentials: false/);
  });

  test('rebuilds docs/, fails if it is stale, then validates', () => {
    assert.match(code, /run: python3 scripts\/website\/build_site\.py\n/);
    assert.match(code, /git status --porcelain -- docs\//);
    assert.match(code, /run: python3 scripts\/website\/validate_site\.py --summary /);
  });

  test('every action is pinned to a full commit SHA', () => {
    const uses = [...code.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    assert.ok(uses.length >= 1);
    for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, u);
  });

  test('stable job name and timeout', () => {
    assert.match(code, /^jobs:\n {2}seo:\n {4}name: Website SEO check\n/m);
    assert.match(code, /timeout-minutes: \d+/);
  });
});

describe('website SEO validator', () => {
  const py = spawnSync('python3', ['--version']);
  test('passes on the committed site, Donations page included', { skip: py.status !== 0 && 'python3 not installed' }, () => {
    const r = spawnSync('python3', ['-B', 'scripts/website/validate_site.py'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const sitemap = fs.readFileSync(path.join(ROOT, 'docs/sitemap.xml'), 'utf8');
    assert.match(sitemap, /<loc>https:\/\/thunder\.cloudgrains\.com\/donate\/<\/loc>/);
    assert.ok(fs.existsSync(path.join(ROOT, 'docs/donate/index.html')));
  });

  // The Google Play version of the app links here, and must not lead to outside payments.
  test('the privacy policy page has no donation links, support message or APK downloads; other pages keep them', () => {
    const page = (p) => fs.readFileSync(path.join(ROOT, 'docs', p, 'index.html'), 'utf8');
    assert.doesNotMatch(page('privacy'), /buymeacoffee|Buy Me a Coffee|donate\//i);
    assert.doesNotMatch(page('privacy'), /href="[^"]*(?:download\/|\.apk|\/releases)"/);
    for (const p of ['', 'download', 'features']) {
      assert.match(page(p), /buymeacoffee\.com/);
      assert.match(page(p), /class="nav-dl"/);
      assert.match(page(p), /donate\/">Donate to Thunder Wallet/);
    }
    // site.js only shows its support message on pages with that footer link.
    const js = fs.readFileSync(path.join(ROOT, 'docs/assets/js/site.js'), 'utf8');
    assert.match(js, /querySelector\('\.site-footer a\[href\$="donate\/"\]'\);\s*if \(!donate\) return;/);
  });
});
