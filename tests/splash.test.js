const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./setup');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const RES = 'android/app/src/main/res';
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// Width/height of a PNG from its IHDR chunk (no image library needed).
function pngSize(file) {
  const b = fs.readFileSync(path.join(ROOT, file));
  assert.equal(b.toString('ascii', 1, 4), 'PNG', `${file} is not a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe('splash screen', () => {
  test('native and in-app splash share the same background colour', () => {
    const native = read(`${RES}/values/colors.xml`).match(/name="splashscreen_background">(#[0-9a-fA-F]{6})</)[1];
    const js = read('SplashScreen.js').match(/export const SPLASH_BG = '(#[0-9a-fA-F]{6})'/)[1];
    const config = JSON.parse(read('app.json')).expo.plugins
      .find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen')[1].backgroundColor;
    assert.equal(native.toLowerCase(), js.toLowerCase());
    assert.equal(config.toLowerCase(), js.toLowerCase());
  });

  test('splash image exists for every density at the 288dp icon size', () => {
    for (const [d, scale] of Object.entries(DENSITIES)) {
      const { w, h } = pngSize(`${RES}/drawable-${d}/splashscreen_image.png`);
      assert.equal(w, Math.round(288 * scale), d);
      assert.equal(h, Math.round(288 * scale), d);
    }
  });

  test('Android 12+ splash theme uses the branded background and icon', () => {
    const v31 = read(`${RES}/values-v31/styles.xml`);
    assert.match(v31, /<style name="Theme\.App\.SplashScreen" parent="AppTheme">/);
    assert.match(v31, /windowSplashScreenBackground">@color\/splashscreen_background</);
    assert.match(v31, /windowSplashScreenAnimatedIcon">@drawable\/splashscreen_image</);
  });

  test('app window background bridges to the first JS frame (no light flash)', () => {
    const styles = read(`${RES}/values/styles.xml`);
    const appTheme = styles.slice(styles.indexOf('<style name="AppTheme"'), styles.indexOf('</style>'));
    assert.match(appTheme, /android:windowBackground">@drawable\/splashscreen</);
    assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:theme="@style\/Theme\.App\.SplashScreen"/);
  });

  test('splash palette contains no blue accents', () => {
    const src = read('SplashScreen.js');
    const hexes = [...src.matchAll(/'#([0-9a-fA-F]{6})'/g)].map((m) => m[1]);
    const rgbas = [...src.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+)/g)].map((m) => m.slice(1, 4).map(Number));
    const rgb = [...hexes.map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))), ...rgbas];
    assert.ok(rgb.length > 0);
    // Blue may not exceed the warmer channels by more than a rounding hair (neutral blacks are fine).
    for (const [r, g, b] of rgb) assert.ok(b - Math.max(r, g) <= 4, `blue-leaning colour rgb(${r},${g},${b})`);
  });

  test('startup has no fixed artificial delay', () => {
    const app = read('App.js');
    assert.doesNotMatch(app, /setTimeout\(\s*r\s*,\s*3000\s*\)/);
    assert.match(read('SplashScreen.js'), /const MIN_VISIBLE_MS = (\d+);/);
    const min = Number(read('SplashScreen.js').match(/const MIN_VISIBLE_MS = (\d+);/)[1]);
    assert.ok(min <= 1500, `minimum splash time ${min}ms is too long`);
  });

  test('referenced splash assets exist', () => {
    for (const a of ['assets/splash-mark.png', 'assets/splash-icon.png']) assert.ok(fs.existsSync(path.join(ROOT, a)), a);
  });
});

describe('version configuration', () => {
  test('app.json, package.json, package-lock and build.gradle agree', () => {
    const app = JSON.parse(read('app.json')).expo;
    const pkg = JSON.parse(read('package.json'));
    const lock = JSON.parse(read('package-lock.json'));
    const gradle = read('android/app/build.gradle');
    const versionName = gradle.match(/versionName\s+"([^"]+)"/)[1];
    const versionCode = Number(gradle.match(/versionCode\s+(\d+)/)[1]);
    assert.equal(pkg.version, app.version);
    assert.equal(lock.version, app.version);
    assert.equal(lock.packages[''].version, app.version);
    assert.equal(versionName, app.version);
    assert.equal(versionCode, app.android.versionCode);
  });
});
