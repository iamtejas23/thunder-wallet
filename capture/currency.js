// Smart Expense Capture: currency markers and number formats.
//
// Reads which currency an amount is written in, and what number a token such
// as "1.234,56" or "1,23,456.78" means. Rules, not guesses:
//   • A symbol or code that names one currency (₹, Rs, INR, €, EUR, £, GBP,
//     USD, US$, C$, CAD, A$, AUD, CHF) is that currency.
//   • A bare "$" is used by many currencies. It is a dollar of unknown kind
//     unless the same message also says USD, CAD or AUD.
//   • A number whose format allows two readings ("1.234" is 1234 in Europe but
//     looks like a decimal elsewhere; "12,50" is 12.50 in Europe but unusual in
//     India, the US or the UK) is returned with `ambiguous: true`, so the
//     review screen asks instead of choosing.
// Amounts are never converted between currencies. Runs on-device only.

export const CAPTURE_CURRENCIES = Object.freeze(['INR', 'EUR', 'USD', 'GBP', 'CAD', 'AUD', 'CHF']);

// Currencies a bare "$" may mean, in the order they are offered.
export const DOLLAR_CODES = Object.freeze(['USD', 'CAD', 'AUD']);

// Currencies whose own convention writes the decimal mark as a comma. Euro
// amounts are written both ways ("€12.50" in Ireland, "12,50 €" in Germany),
// and both are read without asking.
const COMMA_DECIMAL_OK = new Set(['EUR']);
// Currencies where "1.234" means one thousand two hundred and thirty-four.
const DOT_GROUPING_OK = new Set(['EUR']);

const MAX_AMOUNT = 10_000_000; // anything larger is almost certainly a misread number

// Prefix markers. Longer forms come first in the alternation so "US$" and "C$"
// are not read as a bare "$". Codes may touch the number ("INR500", "EUR25").
export const CURRENCY_PREFIX_SRC = String.raw`(₹|\bRs\.?|\bINR|€|\bEUR|£|\bGBP|\bUSD|\bUS\s?\$|\bCA?\$|\bCAD|\bAU?\$|\bAUD|\bCHF|\$)`;
// Suffix markers ("12,50 €", "25.00 EUR", "100 USD", "1 Rs", "1Rs").
export const CURRENCY_SUFFIX_SRC = String.raw`(₹|€|£|\$|Rs\.?|INR|EUR|GBP|USD|CAD|AUD|CHF)(?![A-Za-z])`;
// A number with optional grouping and decimal marks. A separator is only part
// of the number when a digit follows; a space only when exactly three digits
// follow (French/European grouping "1 234,56").
export const AMOUNT_TOKEN_SRC = String.raw`[0-9](?:[0-9]|[.,'](?=[0-9])| (?=[0-9]{3}(?![0-9])))*`;

/**
 * What a currency marker means.
 * @returns {{ code: string|null, dollar: boolean } | null}
 */
export function currencyFromMarker(marker) {
  if (marker == null) return null;
  const m = String(marker).replace(/\s+/g, '').toUpperCase();
  if (m === '₹' || m === 'RS' || m === 'RS.' || m === 'INR') return { code: 'INR', dollar: false };
  if (m === '€' || m === 'EUR') return { code: 'EUR', dollar: false };
  if (m === '£' || m === 'GBP') return { code: 'GBP', dollar: false };
  if (m === 'USD' || m === 'US$') return { code: 'USD', dollar: true };
  if (m === 'CAD' || m === 'C$' || m === 'CA$') return { code: 'CAD', dollar: true };
  if (m === 'AUD' || m === 'A$' || m === 'AU$') return { code: 'AUD', dollar: true };
  if (m === 'CHF') return { code: 'CHF', dollar: false };
  if (m === '$') return { code: null, dollar: true };
  return null;
}

// Currency codes named anywhere in the text, used to settle a bare "$" and
// unmarked amounts. Word boundaries keep "EUROPE" or "USDT" from matching.
export function currencyCodesInText(text) {
  const codes = new Set();
  const s = String(text || '');
  const add = (re, code) => { if (re.test(s)) codes.add(code); };
  add(/₹|\bRs\.?(?=\s*[0-9])|\bINR(?![A-Za-z])/i, 'INR');
  add(/€|\bEUR(?![A-Za-z])/i, 'EUR');
  add(/£|\bGBP(?![A-Za-z])/i, 'GBP');
  add(/\bUSD(?![A-Za-z])|\bUS\s?\$/i, 'USD');
  add(/\bCAD(?![A-Za-z])|\bCA?\$/i, 'CAD');
  add(/\bAUD(?![A-Za-z])|\bAU?\$/i, 'AUD');
  add(/\bCHF(?![A-Za-z])/i, 'CHF');
  return codes;
}

function groupsValid(intPart, sep, { indian = false } = {}) {
  const g = intPart.split(sep);
  if (g.length === 1) return /^[0-9]+$/.test(intPart);
  if (!g.every((x) => /^[0-9]+$/.test(x))) return false;
  if (g[0].length < 1 || g[0].length > 3) return false;
  if (g[g.length - 1].length !== 3) return false;
  // Indian grouping (12,34,567) uses pairs between the first group and the last three digits.
  return g.slice(1, -1).every((x) => x.length === 3 || (indian && x.length === 2));
}

const valueOk = (v) => Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT;
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Read a number token.
 * @param {string} token e.g. "1,234.56", "1.234,56", "12,34,567", "1'234.50", "1 234,56"
 * @param {{ currency?: string|null }} [options] the currency it is written in, if known
 * @returns {{ value: number, ambiguous: boolean, readings: number[], format: string } | null}
 *   `readings` lists every sensible value when `ambiguous` is true (the first is the most likely).
 */
export function parseAmountNumber(token, { currency = null } = {}) {
  if (token == null) return null;
  const s = String(token).trim();
  if (!/^[0-9][0-9.,' ]*$/.test(s) || /[.,' ]$/.test(s)) return null;

  const done = (value, { ambiguous = false, readings, format }) => {
    const v = round2(value);
    if (!valueOk(v)) return null;
    const rs = (readings || [v]).map(round2).filter(valueOk);
    return { value: v, ambiguous, readings: ambiguous ? [...new Set(rs)] : [v], format };
  };

  // Swiss grouping: 1'234.50
  if (s.includes("'")) {
    if (/[ ,]/.test(s)) return null;
    const [intPart, frac, extra] = s.split('.');
    if (extra !== undefined || (frac !== undefined && !/^[0-9]{1,2}$/.test(frac))) return null;
    if (!groupsValid(intPart, "'")) return null;
    return done(Number(`${intPart.replace(/'/g, '')}${frac ? `.${frac}` : ''}`), { format: 'apostrophe' });
  }

  // Space grouping: 1 234,56 / 1 234.56 / 1 234
  if (s.includes(' ')) {
    const m = s.match(/^([0-9 ]+?)(?:([.,])([0-9]{1,2}))?$/);
    if (!m || !groupsValid(m[1], ' ')) return null;
    const whole = Number(m[1].replace(/ /g, ''));
    if (m[2]) return done(Number(`${whole}.${m[3]}`), { format: 'space' });
    // "1 234" could be one number or two ("1" and "234"): ask.
    return done(whole, { ambiguous: true, readings: [whole, Number(m[1].split(' ')[0])], format: 'space' });
  }

  const dots = (s.match(/\./g) || []).length;
  const commas = (s.match(/,/g) || []).length;

  if (dots && commas) {
    const decSep = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const groupSep = decSep === '.' ? ',' : '.';
    const [intPart, frac, extra] = s.split(decSep);
    if (extra !== undefined || !/^[0-9]{1,2}$/.test(frac)) return null;
    if (!groupsValid(intPart, groupSep, { indian: groupSep === ',' })) return null;
    return done(Number(`${intPart.split(groupSep).join('')}.${frac}`), { format: decSep === '.' ? 'dot' : 'comma' });
  }

  if (commas) {
    const [intPart, frac] = s.split(',');
    if (commas === 1 && /^[0-9]{1,2}$/.test(frac)) {
      // Decimal comma: certain for euros, unusual elsewhere.
      const value = Number(`${intPart}.${frac}`);
      return done(value, { ambiguous: !COMMA_DECIMAL_OK.has(currency), format: 'comma' });
    }
    if (!groupsValid(s, ',', { indian: true })) return null;
    return done(Number(s.replace(/,/g, '')), { format: 'dot' });
  }

  if (dots) {
    const parts = s.split('.');
    if (dots === 1 && /^[0-9]{1,2}$/.test(parts[1])) return done(Number(s), { format: 'dot' });
    if (!groupsValid(s, '.')) return null;
    const value = Number(parts.join(''));
    // "1.234.567" can only be grouping; "1.234" is grouping for euros but unclear otherwise.
    return done(value, { ambiguous: dots === 1 && !DOT_GROUPING_OK.has(currency), format: 'comma' });
  }

  return done(Number(s), { format: 'plain' });
}

// ── OCR repair of amount lines (screenshots only) ───────────────────────────────
//
// On-device OCR has no ₹ glyph and sometimes confuses digits with letters. Only a
// line that is nothing but an amount (optional marker + number + optional marker)
// is repaired, so merchant names, UPI IDs and reference numbers are never touched.
//   • O/o → 0 and I/l/| → 1 inside the number
//   • spaces around a decimal or grouping mark are removed ("1, 234 . 50")
// Look-alike letters for ₹ (F, Z, R…) are left as they are: they are not proof
// of a currency.

const REAL_MARKER = String.raw`₹|Rs\.?|INR|€|EUR|£|GBP|US\s?\$|USD|C\$|CA\$|CAD|A\$|AU\$|AUD|CHF|\$`;
const LOOKALIKE = '[ZFR¥%]';
const AMOUNT_LINE_RE = new RegExp(String.raw`^((?:${REAL_MARKER})|${LOOKALIKE})?(\s?)([0-9OoIl|][0-9OoIl|.,' ]*?)(\s?(?:₹|€|£|\$|Rs\.?|INR|EUR|GBP|USD|CAD|AUD|CHF))?$`, 'i');

/**
 * @param {string} text normalised OCR text
 * @returns {{ text: string, corrected: Array<{ start: number, end: number, from: string, to: string }> }}
 */
export function repairOcrAmountLines(text) {
  const corrected = [];
  const lines = [];
  let offset = 0; // position in the repaired text
  for (const line of String(text || '').split('\n')) {
    let next = line;
    const m = line.match(AMOUNT_LINE_RE);
    if (m) {
      const [, pre = '', gap = '', num, suf = ''] = m;
      const realMarker = !!pre && !new RegExp(`^${LOOKALIKE}$`).test(pre);
      const realDigits = /[0-9]/.test(num);
      // Needs a real digit, or a real currency marker, to be an amount at all ("FI" is not);
      // lower-case letters after a look-alike prefix are a word ("Ro", "Fl"), not digits.
      const wordLike = !realMarker && !suf && /^[A-Za-z]/.test(pre) && /[a-z]/.test(num);
      if ((realDigits || realMarker || suf) && !wordLike) {
        const fixed = num.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/\s*([.,])\s*(?=[0-9])/g, '$1');
        if (fixed !== num) {
          next = `${pre}${gap}${fixed}${suf}`;
          corrected.push({ start: offset, end: offset + next.length, from: line, to: next });
        }
      }
    }
    lines.push(next);
    offset += next.length + 1;
  }
  return { text: lines.join('\n'), corrected };
}

/**
 * The ₹ sign on a big screenshot amount is often read as a "7" ("₹1" → "71",
 * "₹349" → "7349"). For a bare number that starts with 7, both readings are
 * returned so the user chooses; nothing is decided from the digits alone.
 * @returns {number[]|null} [without the 7, as read] or null when only one reading makes sense
 */
export function rupeeAsSevenReadings(token) {
  const s = String(token || '');
  if (!/^7[1-9]/.test(s)) return null;
  const rest = parseAmountNumber(s.slice(1));
  const whole = parseAmountNumber(s);
  if (!rest || !whole) return null;
  return [rest.value, whole.value];
}
