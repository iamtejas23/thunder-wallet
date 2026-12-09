// Support / donation link (pure logic, testable without a device).
//
// Thunder Wallet never processes payments: the button only opens the provider's
// hosted Buy Me a Coffee page in the user's own browser, where checkout happens.
// No payment details, wallet data or identifiers are sent by the app.
import { Linking } from 'react-native';

export const DONATION_URL = 'https://buymeacoffee.com/tsmane8787t';
export const DONATION_DISPLAY_URL = 'buymeacoffee.com/tsmane8787t';

// https only, Buy Me a Coffee host only (no lookalike hosts, credentials, ports or
// query strings), and a single profile path segment.
const DONATION_URL_PATTERN = /^https:\/\/(?:www\.)?buymeacoffee\.com\/[A-Za-z0-9_.-]+\/?$/;

/** True only for an https Buy Me a Coffee profile link. */
export function isAllowedDonationUrl(url) {
  return typeof url === 'string' && DONATION_URL_PATTERN.test(url);
}

/**
 * Open the donation page in the external browser with React Native's Linking.
 * Never throws: resolves to { ok: true } or { ok: false, reason } so the screen can
 * explain what happened. `linking` is injectable for tests.
 */
export async function openDonationPage({ url = DONATION_URL, linking = Linking } = {}) {
  if (!isAllowedDonationUrl(url)) return { ok: false, reason: 'invalid-url' };
  if (!linking || typeof linking.openURL !== 'function') return { ok: false, reason: 'unavailable' };
  try {
    await linking.openURL(url);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'open-failed' };
  }
}

/** User-facing explanation for a failed attempt. Always offers the address to type in manually. */
export function donationErrorMessage(reason) {
  const manual = `You can still support Thunder Wallet by visiting ${DONATION_DISPLAY_URL} in any browser.`;
  if (reason === 'invalid-url') {
    return { title: 'Link unavailable', message: `The support link could not be opened. ${manual}` };
  }
  return { title: "Couldn't open your browser", message: `No browser could open the support page. ${manual}` };
}
