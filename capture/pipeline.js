// Smart Expense Capture: input pipeline (pasted/shared text and screenshots).
//
// Platform pieces (OCR, file cleanup) are passed in, so this file has no native
// dependencies and is fully unit-tested. OCR output is treated only as text to
// parse: it is never proof that a payment happened.

import { parseTransaction, SOURCE, STATUS } from './parseTransaction';

export const CAPTURE_ERROR = Object.freeze({
  OCR_UNAVAILABLE: 'ocr_unavailable', // text recognition is not installed on this build/platform
  OCR_FAILED: 'ocr_failed', // the image could not be opened or recognised
  UNREADABLE: 'unreadable', // OCR ran but found no usable text
  ACCESS_DENIED: 'access_denied', // a shared image's temporary permission has ended
  UNSUPPORTED: 'unsupported', // shared content that is neither an image nor text
});

const NATIVE_ERROR = { ERR_ACCESS_DENIED: CAPTURE_ERROR.ACCESS_DENIED, [CAPTURE_ERROR.OCR_UNAVAILABLE]: CAPTURE_ERROR.OCR_UNAVAILABLE };

export const MAX_MESSAGE_LENGTH = 5000;

/** Parse pasted or shared message text. */
export function captureFromText(text, { now = new Date() } = {}) {
  const trimmed = String(text ?? '').slice(0, MAX_MESSAGE_LENGTH);
  return parseTransaction(trimmed, { source: SOURCE.SMS, now });
}

/**
 * Rebuild reading order from OCR lines: rows top-to-bottom, left-to-right in
 * a row. Keeps label/value pairs that sit side by side on one line.
 * @param {{ text?: string, lines?: Array<{ text: string, top?: number, left?: number, bottom?: number }> }} ocr
 */
export function ocrResultToText(ocr) {
  if (!ocr) return '';
  const lines = Array.isArray(ocr.lines) ? ocr.lines.filter((l) => l && typeof l.text === 'string' && l.text.trim()) : [];
  const positioned = lines.every((l) => Number.isFinite(l.top) && Number.isFinite(l.left));
  if (!lines.length || !positioned) return typeof ocr.text === 'string' ? ocr.text : lines.map((l) => l.text).join('\n');

  const sorted = [...lines].sort((a, b) => a.top - b.top || a.left - b.left);
  const rows = [];
  for (const line of sorted) {
    const height = Math.max(1, (Number.isFinite(line.bottom) ? line.bottom : line.top + 20) - line.top);
    const centre = line.top + height / 2;
    const row = rows.find((r) => Math.abs(r.centre - centre) <= Math.min(r.height, height) / 2);
    if (row) row.items.push(line);
    else rows.push({ centre, height, items: [line] });
  }
  return rows
    .sort((a, b) => a.centre - b.centre)
    .map((r) => r.items.sort((a, b) => a.left - b.left).map((l) => l.text.trim()).join('  '))
    .join('\n');
}

/**
 * Read a screenshot and parse it.
 * @param {string} uri
 * @param {{ recognize?: (uri: string) => Promise<object>, cleanup?: (uri: string) => Promise<void>, now?: Date }} deps
 * @returns {Promise<{ ok: true, result: object } | { ok: false, error: string }>}
 */
export async function captureFromImage(uri, { recognize, cleanup, now = new Date() } = {}) {
  try {
    if (typeof recognize !== 'function') return { ok: false, error: CAPTURE_ERROR.OCR_UNAVAILABLE };
    let ocr;
    try {
      ocr = await recognize(uri);
    } catch (e) {
      return { ok: false, error: NATIVE_ERROR[e?.code] || CAPTURE_ERROR.OCR_FAILED };
    }
    const text = ocrResultToText(ocr);
    if (text.replace(/\s/g, '').length < 6 || !/[0-9]/.test(text)) return { ok: false, error: CAPTURE_ERROR.UNREADABLE };
    const result = parseTransaction(text, { source: SOURCE.SCREENSHOT, now });
    if (result.status === STATUS.EMPTY) return { ok: false, error: CAPTURE_ERROR.UNREADABLE };
    // The recognised text in reading order, before any clean-up, for review and debugging (never saved).
    result.ocrText = text;
    return { ok: true, result };
  } finally {
    // The picked copy of the screenshot is deleted whatever happened.
    if (typeof cleanup === 'function') {
      try { await cleanup(uri); } catch { /* best effort; the OS also clears the cache */ }
    }
  }
}
