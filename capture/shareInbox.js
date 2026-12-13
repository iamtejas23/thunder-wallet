// Smart Expense Capture: content shared into Thunder Wallet from another app
// (a bank SMS via "Share", or a payment screenshot from the gallery).
//
// Uses expo-sharing's raw share payloads only. Its "resolved" variant can go
// online to describe shared URLs, so it is deliberately not used.

import * as Sharing from 'expo-sharing';

/**
 * Choose what Smart Capture should open from the raw share payloads.
 * One transaction is reviewed at a time: with several images, the first is
 * read and `skipped` says how many were left out.
 * @param {Array<{ value: string, shareType: string, mimeType?: string }>} payloads
 * @returns {{ kind: 'text', text: string } | { kind: 'image', uri: string, skipped: number }
 *          | { kind: 'unsupported' } | null}
 */
export function pickSharePayload(payloads) {
  if (!Array.isArray(payloads) || !payloads.length) return null;
  const valid = (p) => p && typeof p.value === 'string' && p.value.trim();
  const images = payloads.filter((p) => valid(p) && p.shareType === 'image');
  if (images.length) return { kind: 'image', uri: images[0].value, skipped: images.length - 1 };
  const text = payloads.find((p) => valid(p) && (p.shareType === 'text' || p.shareType === 'url'));
  if (text) return { kind: 'text', text: text.value };
  return { kind: 'unsupported' }; // e.g. a video or document: say so instead of failing silently
}

export function readIncomingShare(sharing = Sharing) {
  try {
    if (typeof sharing.getSharedPayloads !== 'function') return null;
    return pickSharePayload(sharing.getSharedPayloads());
  } catch {
    return null;
  }
}

export function clearIncomingShare(sharing = Sharing) {
  try {
    if (typeof sharing.clearSharedPayloads === 'function') sharing.clearSharedPayloads();
  } catch { /* nothing to clear */ }
}
