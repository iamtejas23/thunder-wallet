const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, loadFresh } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const S = () => loadFresh('SupportLink.js');
const URL = 'https://buymeacoffee.com/tsmane8787t';

// Records every URL the fake browser is asked to open.
function fakeLinking(impl) {
  const opened = [];
  return {
    opened,
    openURL: (url) => { opened.push(url); return impl ? impl(url) : Promise.resolve(true); },
  };
}

describe('Support · opening the donation page', () => {
  test('the donation link is the https Buy Me a Coffee page', () => {
    const { DONATION_URL, DONATION_DISPLAY_URL, isAllowedDonationUrl } = S();
    assert.equal(DONATION_URL, URL);
    assert.equal(DONATION_DISPLAY_URL, 'buymeacoffee.com/tsmane8787t');
    assert.ok(isAllowedDonationUrl(DONATION_URL));
  });

  test('opens the page exactly once in the external browser', async () => {
    const linking = fakeLinking();
    assert.deepEqual(await S().openDonationPage({ linking }), { ok: true });
    assert.deepEqual(linking.opened, [URL]);
  });

  test("uses React Native's Linking by default", async () => {
    const RN = require('react-native');
    const original = RN.Linking.openURL;
    const opened = [];
    RN.Linking.openURL = async (url) => { opened.push(url); };
    try {
      assert.deepEqual(await S().openDonationPage(), { ok: true });
      assert.deepEqual(opened, [URL]);
    } finally {
      RN.Linking.openURL = original;
    }
  });

  test('a browser that fails to open is reported, not thrown', async () => {
    const linking = fakeLinking(() => Promise.reject(new Error('No Activity found to handle Intent')));
    assert.deepEqual(await S().openDonationPage({ linking }), { ok: false, reason: 'open-failed' });
    assert.equal(linking.opened.length, 1);
  });

  test('a synchronous error from Linking is handled too', async () => {
    const linking = { openURL: () => { throw new Error('boom'); } };
    assert.deepEqual(await S().openDonationPage({ linking }), { ok: false, reason: 'open-failed' });
  });

  test('missing Linking support is reported as unavailable', async () => {
    assert.deepEqual(await S().openDonationPage({ linking: null }), { ok: false, reason: 'unavailable' });
    assert.deepEqual(await S().openDonationPage({ linking: {} }), { ok: false, reason: 'unavailable' });
  });

  test('an invalid or unexpected link is never opened', async () => {
    const linking = fakeLinking();
    for (const url of ['', 'http://buymeacoffee.com/tsmane8787t', 'https://evil.example/tsmane8787t']) {
      assert.deepEqual(await S().openDonationPage({ url, linking }), { ok: false, reason: 'invalid-url' });
    }
    assert.deepEqual(linking.opened, []);
  });

  test('only https Buy Me a Coffee profile links are accepted', () => {
    const { isAllowedDonationUrl: ok } = S();
    assert.ok(ok('https://www.buymeacoffee.com/tsmane8787t'));
    assert.ok(ok('https://buymeacoffee.com/tsmane8787t/'));
    const rejected = [
      'http://buymeacoffee.com/tsmane8787t',
      'https://buymeacoffee.com.evil.example/tsmane8787t',
      'https://evil.example/buymeacoffee.com/tsmane8787t',
      'https://user@buymeacoffee.com/tsmane8787t',
      'https://buymeacoffee.com:8443/tsmane8787t',
      'https://buymeacoffee.com/',
      'https://buymeacoffee.com/tsmane8787t?next=https://evil.example',
      'https://buymeacoffee.com/tsmane8787t/../../x',
      'javascript:alert(1)',
      ' https://buymeacoffee.com/tsmane8787t',
      null, undefined, 42, {},
    ];
    for (const url of rejected) assert.equal(ok(url), false, `should reject ${String(url)}`);
  });

  test('every failure has a friendly message with the address to visit manually', () => {
    const { donationErrorMessage, DONATION_DISPLAY_URL } = S();
    for (const reason of ['open-failed', 'unavailable', 'invalid-url', 'something-else']) {
      const { title, message } = donationErrorMessage(reason);
      assert.ok(title.length > 0, reason);
      assert.ok(message.includes(DONATION_DISPLAY_URL), reason);
    }
  });
});

describe('Support · screen and Settings entry', () => {
  test('Settings → About has a "Support the project" row that opens the support screen', () => {
    const s = read('SettingsScreen.js');
    assert.match(s, /import SupportModal from '\.\/SupportScreen';/);
    assert.match(s, /label="Support the project"/);
    assert.match(s, /accessibilityLabel="Support the project"/);
    assert.match(s, /setShowSupport\(true\)/);
    assert.match(s, /<SupportModal visible=\{showSupport\} onClose=\{\(\) => setShowSupport\(false\)\} \/>/);
    const about = s.slice(s.indexOf('title="About"'));
    assert.ok(s.includes('title="About"'), 'Settings has an About section');
    assert.ok(about.indexOf('Support the project') < about.indexOf('Check for updates'), 'row sits in the About section');
  });

  test('the support screen thanks users and shows the Buy Me a Coffee button and the note', () => {
    const s = read('SupportScreen.js');
    assert.ok(s.includes("export const SUPPORT_NOTE = 'Optional support. Every contribution helps us improve Thunder Wallet.';"));
    assert.match(s, /\{SUPPORT_NOTE\}/);
    assert.match(s, /Thank you for using Thunder Wallet\./);
    assert.match(s, /'Buy Me a Coffee'/);
    assert.match(s, /const BMC_YELLOW = '#FFDD00';/);
  });

  test('the button goes through openDonationPage and explains failures', () => {
    const s = read('SupportScreen.js');
    assert.match(s, /await openDonationPage\(\)/);
    assert.match(s, /donationErrorMessage\(result\.reason\)/);
    assert.match(s, /Alert\.alert\(title, message\)/);
    assert.match(s, /if \(opening\) return;/, 'double taps are ignored while the browser opens');
    assert.doesNotMatch(s, /Linking\./, 'the screen never calls Linking directly');
  });

  test('the support screen is accessible', () => {
    const s = read('SupportScreen.js');
    assert.match(s, /accessibilityRole="header"/);
    assert.match(s, /accessibilityLabel="Buy Me a Coffee"/);
    assert.match(s, /accessibilityHint="Opens buymeacoffee\.com in your browser"/);
    assert.match(s, /accessibilityState=\{\{ busy: opening, disabled: opening \}\}/);
    assert.match(s, /accessibilityLabel="Close"/);
    assert.match(s, /onRequestClose=\{handleClose\}/, 'Android back closes the screen');
  });

  test('no payment processing, payment SDKs or stored payment data in the app', () => {
    const pkg = JSON.parse(read('package.json'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    assert.deepEqual(deps.filter((d) => /stripe|paypal|braintree|razorpay|iap|purchase|billing|payment/i.test(d)), []);
    const code = read('SupportScreen.js') + read('SupportLink.js');
    assert.doesNotMatch(code, /TextInput|AsyncStorage|SecureStore|fetch\(|XMLHttpRequest|WebView/);
  });

  test('app navigation is unchanged: no new navigator screens', () => {
    const m = read('MainApp.js');
    assert.doesNotMatch(m, /Support/);
    assert.equal((m.match(/<Tab\.Screen /g) || []).length, 6);
  });
});
