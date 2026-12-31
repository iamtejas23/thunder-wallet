const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT, loadFresh } = require('./setup');
const { FORBIDDEN, MUST_CONTAIN, checkBundle, elfLoadAlignment } = require('../scripts/check-play-bundle');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WORKFLOW = '.github/workflows/android-play.yml';
const PLAY_FILES = ['Distribution', 'SupportScreen', 'UpdateChecker', 'UpdateModal'];

const sourceExts = (edition) => {
  const env = { ...process.env, THUNDER_DISTRIBUTION: edition };
  if (edition === undefined) delete env.THUNDER_DISTRIBUTION;
  return spawnSync(process.execPath, ['-p', "JSON.stringify(require('./metro.config.js').resolver.sourceExts)"], { cwd: ROOT, env, encoding: 'utf8' });
};

// Follow the app's own relative imports from index.js, the way Metro would.
function filesIn(edition) {
  const exts = edition === 'play' ? ['play.js', 'js'] : ['js'];
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, spec] of read(file).matchAll(/(?:from|import|require\()\s*'(\.[^']*)'/g)) {
      const base = path.join(path.dirname(file), spec);
      if (/\.(png|ttf|json)$/.test(base)) continue;
      const hit = [base, ...exts.map((e) => `${base}.${e}`), ...exts.map((e) => `${base}/index.${e}`)]
        .find((f) => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile());
      assert.ok(hit, `${file} imports ${spec}, which was not found`);
      visit(hit);
    }
  };
  visit('index.js');
  return seen;
}

describe('Play edition: which files are used', () => {
  test('the GitHub edition is the default and never sees .play.js files', () => {
    for (const edition of [undefined, 'github']) {
      const r = sourceExts(edition);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(!r.stdout.includes('play.js'));
    }
  });

  test('the Play edition looks for .play.js first', () => {
    const r = sourceExts('play');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout)[0], 'play.js');
  });

  test('a mistyped edition stops the build', () => {
    assert.notEqual(sourceExts('Play').status, 0);
  });

  test('every replacement exports the same names as the original', () => {
    const names = (f) => [...read(f).matchAll(/^export (?:default |async )*(?:function|const) (\w+)/gm)].map((m) => m[1]).sort();
    for (const f of ['Distribution', 'UpdateChecker', 'UpdateModal']) assert.deepEqual(names(`${f}.play.js`), names(`${f}.js`), f);
    assert.match(read('SupportScreen.play.js'), /^export default function SupportModal/m);
  });

  test('no updater or donation code is reachable in the Play edition', () => {
    const files = filesIn('play');
    for (const f of PLAY_FILES) {
      assert.ok(files.has(`${f}.play.js`), `${f}.play.js is used`);
      assert.ok(!files.has(`${f}.js`), `${f}.js is left out`);
    }
    for (const f of ['SupportLink.js', 'UpdateGuide.js']) assert.ok(!files.has(f), `${f} is left out`);
    for (const f of files) for (const text of FORBIDDEN) assert.ok(!read(f).includes(text), `${f} contains "${text}"`);
    assert.ok([...files].some((f) => read(f).includes(MUST_CONTAIN)));
  });

  test('the GitHub edition keeps both features', () => {
    const files = filesIn('github');
    for (const f of [...PLAY_FILES.map((n) => `${n}.js`), 'SupportLink.js', 'UpdateGuide.js']) assert.ok(files.has(f), f);
    assert.ok(![...files].some((f) => f.endsWith('.play.js')));
  });

  test('Settings hides both rows when the edition does not offer them', () => {
    const s = read('SettingsScreen.js');
    assert.match(s, /\{!!SUPPORT_SUBLABEL && \(\s*<Row\s+icon="heart-outline"/);
    assert.match(s, /\{SELF_UPDATE && \(\s*<Row\s+icon="refresh-outline"/);
    assert.deepEqual({ ...loadFresh('Distribution.play.js') }, { SELF_UPDATE: false, SUPPORT_SUBLABEL: null });
    assert.deepEqual({ ...loadFresh('Distribution.js') }, { SELF_UPDATE: true, SUPPORT_SUBLABEL: 'Optional, through Buy Me a Coffee' });
  });
});

describe('GitHub edition: version check', () => {
  // The real module, with React and Expo replaced and a fake network.
  const Module = require('module');
  async function latest(current, response) {
    const origLoad = Module._load;
    const origFetch = globalThis.fetch;
    Module._load = function load(request, ...rest) {
      if (request === 'expo-constants') return { __esModule: true, default: { expoConfig: { version: current } } };
      if (request === 'react') return { useEffect() {}, useState: (v) => [v, () => {}] };
      return origLoad.call(this, request, ...rest);
    };
    globalThis.fetch = async () => response;
    try { return await loadFresh('UpdateChecker.js').fetchLatestRelease(); } finally {
      Module._load = origLoad;
      globalThis.fetch = origFetch;
    }
  }
  const release = (tag) => ({ ok: true, json: async () => ({ tag_name: tag, html_url: 'page', assets: [{ browser_download_url: 'apk' }] }) });

  test('reports whether the release is newer', async () => {
    assert.deepEqual(await latest('3.5.0', release('v3.5.1')), { latestVersion: 'v3.5.1', downloadUrl: 'apk', isNewer: true });
    assert.equal((await latest('3.5.0', release('v3.10.0'))).isNewer, true);
    assert.equal((await latest('3.5.0', release('v3.5.0'))).isNewer, false);
    assert.equal((await latest('3.5.0', release('v2.9.9'))).isNewer, false);
  });

  test('throws when GitHub answers with an error', async () => {
    await assert.rejects(latest('3.5.0', { ok: false }));
  });
});

describe('Play bundle check script', () => {
  const elf = (align) => {
    const b = Buffer.alloc(120);
    b.writeUInt32BE(0x7f454c46, 0); b[4] = 2; b[5] = 1;
    b.writeBigUInt64LE(64n, 32); b.writeUInt16LE(56, 54); b.writeUInt16LE(1, 56);
    b.writeUInt32LE(1, 64); b.writeBigUInt64LE(BigInt(align), 112);
    return b;
  };
  const check = (js, lib) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'play-bundle-'));
    try {
      fs.mkdirSync(path.join(dir, 'base/assets'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'base/lib/arm64-v8a'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'base/assets/index.android.bundle'), js);
      fs.writeFileSync(path.join(dir, 'base/lib/arm64-v8a/libx.so'), lib);
      return checkBundle(dir);
    } finally { fs.rmSync(dir, { recursive: true }); }
  };

  test('passes a clean bundle', () => assert.deepEqual(check(MUST_CONTAIN, elf(16384)), []));

  test('finds left-over updater or donation text, in either text encoding', () => {
    for (const text of FORBIDDEN) {
      assert.equal(check(MUST_CONTAIN + text, elf(16384)).length, 1, text);
      assert.equal(check(Buffer.concat([Buffer.from(MUST_CONTAIN), Buffer.from(text, 'utf16le')]), elf(16384)).length, 1, text);
    }
  });

  test('fails when the JavaScript cannot be searched', () => assert.equal(check('compressed', elf(16384)).length, 1));

  test('finds libraries built for 4 KB pages', () => {
    assert.equal(elfLoadAlignment(elf(4096)), 4096);
    assert.match(check(MUST_CONTAIN, elf(4096))[0], /libx\.so is aligned to 4096/);
    assert.equal(check(MUST_CONTAIN, Buffer.from('junk')).length, 1);
  });
});

describe('Play bundle workflow', () => {
  const wf = read(WORKFLOW);
  const code = wf.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

  test('is started by hand, has a read-only token and publishes nothing', () => {
    assert.match(code, /^on:\n {2}workflow_dispatch:\n\npermissions:\n {2}contents: read\n/m);
    assert.doesNotMatch(code, /: write|gh release|git push|androidpublisher/);
  });

  test('builds the Play edition without a build cache, from master only', () => {
    assert.match(code, /THUNDER_DISTRIBUTION: play/);
    assert.match(code, /bundleRelease/);
    assert.match(code, /--no-build-cache/);
    assert.doesNotMatch(code, /actions\/cache@/);
    assert.match(code, /merge-base --is-ancestor "\$COMMIT" refs\/remotes\/origin\/master/);
  });

  test('uses the existing key, never makes one, and removes it afterwards', () => {
    assert.match(code, /EXPECTED_SIGNING_CERT_SHA256: 9b8d9e6622c1d34613562a56f38b2158f62a3ff3d032b3e5ae3b06147ac9a324/);
    assert.doesNotMatch(code, /genkeypair/);
    assert.match(code, /name: Remove signing material\n\s+if: always\(\)/);
  });

  test('actions are pinned, and scripts are valid and take no expressions', () => {
    const uses = [...code.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    assert.ok(uses.length >= 4);
    for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, u);
    const scripts = [...wf.matchAll(/^( *)run: \|\n((?:\1 {2}.*\n|\s*\n)+)/gm)].map((m) => m[2]);
    assert.ok(scripts.length >= 5);
    for (const s of scripts) {
      assert.doesNotMatch(s, /\$\{\{/);
      const r = spawnSync('bash', ['-n'], { input: s, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    }
  });

  test('the GitHub release workflow still builds the GitHub edition', () => {
    assert.doesNotMatch(read('.github/workflows/android-release.yml'), /THUNDER_DISTRIBUTION/);
  });
});
