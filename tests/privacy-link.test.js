const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

describe('Privacy policy link', () => {
  const s = read('SettingsScreen.js');
  const url = s.match(/const PRIVACY_POLICY_URL = '([^']+)';/)?.[1];

  test('points at the privacy page this repository publishes', () => {
    assert.equal(url, `https://${read('docs/CNAME').trim()}/privacy/`);
    assert.ok(read('docs/privacy/index.html').includes(`rel="canonical" href="${url}"`));
  });

  test('is the first row in Settings → About, in every edition', () => {
    const about = s.slice(s.indexOf('<Section title="About">'));
    // Directly inside the section, so no edition switch can hide it (Google Play requires it).
    assert.match(about, /^<Section title="About">\s*<Row\s+icon="shield-checkmark-outline"\s+label="Privacy policy"/);
    assert.match(about, /onPress=\{openPrivacyPolicy\}/);
  });

  test('shows the address when no browser can open it', () => {
    assert.match(s, /await Linking\.openURL\(PRIVACY_POLICY_URL\);\s*\} catch \{\s*Alert\.alert\([^;]*\$\{PRIVACY_POLICY_URL\}/);
  });
});
