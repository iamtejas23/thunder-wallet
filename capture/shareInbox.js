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
const GENERIC_TYPES = new Set(['', 'application/octet-stream', '*/*', 'application/*']);
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|heic|heif)$/i;
const ANY_EXT_RE = /\.[a-z0-9]{2,5}$/i;
// A "file" whose provider gave no useful type and whose name, if it has an
// extension, is an image's.
function maybeImage(p) {
  if (!GENERIC_TYPES.has(String(p.mimeType || '').toLowerCase())) return false;
  const path = String(p.value).split(/[?#]/)[0];
  return IMAGE_EXT_RE.test(path) || !ANY_EXT_RE.test(path);
}

export function pickSharePayload(payloads) {
  if (!Array.isArray(payloads) || !payloads.length) return null;
  const valid = (p) => p && typeof p.value === 'string' && p.value.trim();
  let images = payloads.filter((p) => valid(p) && p.shareType === 'image');
  // Thunder Wallet only accepts image/* and text/plain shares, so a generic "file"
  // must have been sent as an image whose provider reports a vague type
  // (e.g. application/octet-stream). Try to read it; a non-image fails cleanly.
  if (!images.length) images = payloads.filter((p) => valid(p) && p.shareType === 'file' && maybeImage(p));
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
