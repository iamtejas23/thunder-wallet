// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Two editions are built from the same code:
//   github (default)  the APK on GitHub Releases, with update checks and the support page
//   play              the Google Play bundle. `X.play.js` replaces `X.js` where it exists,
//                     so the replaced code is not in the bundle at all.
const DISTRIBUTION = process.env.THUNDER_DISTRIBUTION || 'github';
if (!['github', 'play'].includes(DISTRIBUTION)) {
  throw new Error(`THUNDER_DISTRIBUTION must be "github" or "play", not "${DISTRIBUTION}".`);
}
if (DISTRIBUTION === 'play') {
  config.resolver.sourceExts = ['play.js', ...config.resolver.sourceExts];
}

module.exports = config;
