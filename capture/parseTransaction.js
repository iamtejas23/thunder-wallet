// Smart Expense Capture: deterministic transaction parser.
//
// Turns the text of a bank SMS, payment notification or OCR'd payment
// screenshot into *suggested* transaction fields with a confidence for each.
// It never decides on its own that a transaction happened: every result goes
// to an editable review screen, and anything uncertain is left empty or marked
// for the user to check. Rules, not guesses:
//   • An account balance / available limit is never used as the amount.
//   • A credit is never typed as an expense; a refund is never a new expense.
//   • A missing date or amount stays missing (no "today" fallback).
//   • Several different possible amounts → the user picks one.
//   • OTPs, failed payments, payment requests and reminders are not transactions.
//   • A currency is read only from what the text says. A bare "$" or two
//     different currencies are left for the user to choose; amounts are never
//     converted.
// Runs entirely on-device, with no network or storage access.

import {
  AMOUNT_TOKEN_SRC, CURRENCY_PREFIX_SRC, CURRENCY_SUFFIX_SRC, DOLLAR_CODES,
  currencyCodesInText, currencyFromMarker, parseAmountNumber, repairOcrAmountLines, rupeeAsSevenReadings,
} from './currency';

export const CONFIDENCE = Object.freeze({
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
  AMBIGUOUS: 'ambiguous',
  MISSING: 'missing',
});

export const KIND = Object.freeze({
  DEBIT: 'debit',
  CREDIT: 'credit',
  REFUND: 'refund',
  TRANSFER: 'transfer',
  UNKNOWN: 'unknown',
});

export const STATUS = Object.freeze({
  READY: 'ready', // every required field found with high confidence (still needs the user's confirmation)
  REVIEW: 'review', // all required fields present, some need checking
  NEEDS_INPUT: 'needs_input', // a required field is missing or ambiguous
  NOT_TRANSACTION: 'not_transaction', // OTP, failed payment, request, reminder…
  EMPTY: 'empty', // nothing to read
});

export const SOURCE = Object.freeze({ SMS: 'sms', SCREENSHOT: 'screenshot' });

// Why a message is not a completed transaction. UI text lives with the UI.
export const NOT_TRANSACTION_REASON = Object.freeze({
  OTP: 'otp',
  FAILED: 'failed',
  REQUEST: 'request',
  UPCOMING: 'upcoming',
  REMINDER: 'reminder',
  REFUND_PENDING: 'refund_pending',
  BALANCE_ONLY: 'balance_only',
});


// ── Text normalisation ──────────────────────────────────────────────────────────

export function normalizeText(raw) {
  if (raw == null) return '';
  return String(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[  -​  　﻿]/g, ' ')
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

// ── Amounts ─────────────────────────────────────────────────────────────────────

// A number ends where no digit, decimal/grouping mark + digit, or date-like "/5" follows.
const TOKEN_END = String.raw`(?![0-9]|[.,'][0-9]|[/-][0-9])`;
// "₹ 1,23,456.78", "Rs.500", "INR 500.00", "Rs 500/-", "€12,50", "£1,234.56", "US$ 20", "$5.99"
const CURRENCY_AMOUNT_RE = new RegExp(`${CURRENCY_PREFIX_SRC}\\s*(${AMOUNT_TOKEN_SRC})${TOKEN_END}`, 'gi');
// "12,50 €", "25.00 EUR", "100 USD"
const SUFFIX_AMOUNT_RE = new RegExp(`(?<![0-9.,'/:-])(${AMOUNT_TOKEN_SRC})\\s?${CURRENCY_SUFFIX_SRC}`, 'gi');
// "Amount: 500.00", "Txn Amt 500" (no currency symbol)
const LABELLED_AMOUNT_RE = new RegExp(String.raw`\b(?:amount|amt)\b(?:\s*(?:paid|debited|credited|of|is))?\s*[:-]?\s*(${AMOUNT_TOKEN_SRC})${TOKEN_END}`, 'gi');
// "debited by 500.0" (SBI UPI), "credited with 1500" (no currency symbol)
const VERB_AMOUNT_RE = new RegExp(String.raw`\b(?:debited|credited|spent|paid|sent|received|withdrawn|charged)\s+(?:by|for|with|of)\s*(${AMOUNT_TOKEN_SRC})${TOKEN_END}(?!\s*(?:\/|-)\s*\d)`, 'gi');

/**
 * A number token read without any currency context. Returns null for formats
 * that are invalid or that could mean two things ("12,34", "1.234").
 */
export function parseAmountToken(token) {
  const r = parseAmountNumber(token);
  return r && !r.ambiguous ? r.value : null;
}

// Clause preceding a position: cut at the previous amount and at sentence ends,
// so "…balance will update. Rs 500 debited" does not read as a balance.
function clauseBefore(text, start, floor) {
  const from = Math.max(floor, start - 60);
  let before = text.slice(from, start);
  let cut = -1;
  for (const m of before.matchAll(/[.;!?](?=\s|$)|\n/g)) cut = m.index;
  if (cut >= 0) before = before.slice(cut + 1);
  return before.toLowerCase();
}

const BALANCE_BEFORE_RE = /(?:\bbal(?:ance)?\b|\bbal\.|\bavl\b|\bavail(?:able)?\b|\blmt\b|\blimit\b|\bclosing\b|\bledger\b|\bfunds? available\b)/;
const BALANCE_AFTER_RE = /^\s*(?:is\s+)?(?:your\s+|the\s+)?(?:avl\.?|available|avail\.?|closing|current|total)?\s*(?:bal(?:ance)?|limit|lmt)\b/;
const DUE_BEFORE_RE = /\b(?:due|min(?:imum)?|outstanding|emi of|statement)\b/;
const SECONDARY_BEFORE_RE = /\b(?:cashback|cash back|fee|fees|charges?|gst|tax|discount|saved|savings of|reward|points|convenience)\b/;
const TX_BEFORE_RE = /\b(?:(?:paid|sent) you|debited|credited|spent|paid|sent|received|withdrawn|withdrawal|transferred|deposited|purchase|txn|transaction|payment|refund(?:ed)?|reversed|reversal|amount|amt|debit|credit|dr|cr|for|of|by|with)\b[^a-z0-9]*$/;
const TX_AFTER_RE = /^\s*(?:\/-\s*)?(?:has been |is |was |have been )?(?:successfully )?(?:debited|credited|spent|paid|sent|received|withdrawn|transferred|deposited|refunded|reversed)\b/;

function amountRole(text, start, end, floor, { sameLineAfter = false } = {}) {
  const before = clauseBefore(text, start, floor);
  let after = text.slice(end, end + 40).toLowerCase();
  // On a screenshot each line is its own field: words on the next line describe the next value.
  if (sameLineAfter) after = after.split('\n')[0];
  if (BALANCE_BEFORE_RE.test(before) || BALANCE_AFTER_RE.test(after)) return 'balance';
  if (TX_AFTER_RE.test(after)) return 'transaction';
  if (DUE_BEFORE_RE.test(before)) return 'due';
  if (SECONDARY_BEFORE_RE.test(before)) return 'secondary';
  if (TX_BEFORE_RE.test(before)) return 'transaction';
  return 'unlabelled';
}

// The one currency code the text names, if it names exactly one.
const onlyCode = (codes) => (codes.size === 1 ? [...codes][0] : null);

function candidateFrom(token, marker, contextCode) {
  const cur = marker ? currencyFromMarker(marker) : null;
  const num = parseAmountNumber(token, { currency: cur?.code || (cur ? null : contextCode) });
  if (!num) return null;
  return {
    value: num.value,
    formatAmbiguous: num.ambiguous,
    readings: num.readings,
    currency: cur?.code || null,
    dollar: !!cur?.dollar && !cur.code,
  };
}

const BARE_LINE_RE = new RegExp(`^(?:([ZFR¥%₹])\\s?)?(${AMOUNT_TOKEN_SRC})$`);

// Screenshot lines just above or below an amount that say what it is. Payment
// apps put the label on its own line ("Paid to", "Completed", "Available balance").
const PAY_LINE_RE = /^(?:paid to|sent to|you paid|you sent|payment to|amount paid|paid amount|transaction amount|total amount|amount|you received|received from|money received|money sent|payment successful|payment completed|transaction successful|paid successfully|completed|successful|success|paid|sent|received|debited|credited)\b/i;
const BALANCE_LINE_RE = /^(?:(?:available|avl\.?|avail\.?|current|account|closing|total)\s+)?(?:bal(?:ance)?|limit)\b/i;

// A label describes the value under it; only a status ("Completed") may sit under the amount.
const STATUS_LINE_RE = /^(?:completed|successful|success|payment successful|transaction successful|paid successfully|paid|sent|received)\b/i;

function lineContextRole(lines, index) {
  const prev = lines[index - 1] || '';
  const next = lines[index + 1] || '';
  if (BALANCE_LINE_RE.test(prev)) return 'balance';
  if (PAY_LINE_RE.test(prev) || STATUS_LINE_RE.test(next)) return 'transaction';
  return null;
}

// Every amount-looking number with what surrounds it, and the currency it is written in.
export function findAmountCandidates(text, { source = SOURCE.SMS, corrected = [] } = {}) {
  const found = [];
  const taken = [];
  const overlaps = (s, e) => taken.some(([a, b]) => s < b && e > a);
  const contextCode = onlyCode(currencyCodesInText(text));

  for (const m of text.matchAll(CURRENCY_AMOUNT_RE)) {
    const c = candidateFrom(m[2], m[1], contextCode);
    if (!c) continue;
    found.push({ ...c, start: m.index, end: m.index + m[0].length, marked: true });
    taken.push([m.index, m.index + m[0].length]);
  }
  for (const m of text.matchAll(SUFFIX_AMOUNT_RE)) {
    const end = m.index + m[0].length;
    if (overlaps(m.index, end)) continue;
    const c = candidateFrom(m[1], m[2], contextCode);
    if (!c) continue;
    found.push({ ...c, start: m.index, end, marked: true });
    taken.push([m.index, end]);
  }
  for (const re of [LABELLED_AMOUNT_RE, VERB_AMOUNT_RE]) for (const m of text.matchAll(re)) {
    const numStart = m.index + m[0].length - m[1].length;
    if (overlaps(numStart, m.index + m[0].length)) continue;
    const c = candidateFrom(m[1], null, contextCode);
    if (!c) continue;
    found.push({ ...c, start: numStart, end: m.index + m[0].length, marked: true, labelled: true });
    taken.push([m.index, m.index + m[0].length]);
  }

  // Screenshots: OCR sometimes drops or misreads the ₹ sign on the big amount
  // (ML Kit's Latin model has no ₹ and returns a look-alike: F, Z, R, ¥, %).
  // A line that is only a number is a weak, clearly-flagged fallback.
  if (source === SOURCE.SCREENSHOT && !found.length) {
    let offset = 0;
    for (const line of text.split('\n')) {
      const m = line.match(BARE_LINE_RE);
      if (m) {
        const token = m[2];
        const digits = token.replace(/[,.' ]/g, '');
        const isYear = /^(19|20)\d\d$/.test(token);
        const c = candidateFrom(token, null, contextCode);
        if (c && !isYear && digits.length <= 8) {
          // No symbol at all and a leading 7: the "7" may be the ₹ sign ("₹1" → "71").
          const sevens = m[1] ? null : rupeeAsSevenReadings(token);
          if (sevens) Object.assign(c, { formatAmbiguous: true, readings: sevens, symbolMisread: true });
          found.push({ ...c, start: offset, end: offset + line.length, marked: false, bare: true, lookalike: m[1] || null });
        }
      }
      offset += line.length + 1;
    }
  }

  found.sort((a, b) => a.start - b.start);
  const lines = text.split('\n');
  const lineStarts = [];
  lines.reduce((pos, l) => { lineStarts.push(pos); return pos + l.length + 1; }, 0);
  const lineOf = (pos) => { let i = 0; while (i + 1 < lineStarts.length && lineStarts[i + 1] <= pos) i += 1; return i; };
  let prevEnd = 0;
  for (const c of found) {
    c.role = c.bare ? 'unlabelled' : amountRole(text, c.start, c.end, prevEnd, { sameLineAfter: source === SOURCE.SCREENSHOT });
    if (source === SOURCE.SCREENSHOT && c.role === 'unlabelled') c.role = lineContextRole(lines, lineOf(c.start)) || 'unlabelled';
    if (corrected.some((r) => c.start < r.end && c.end > r.start)) c.ocrCorrected = true;
    prevEnd = c.end;
  }
  return found;
}

// Same number in the same currency (or with no currency shown) counts once.
const amountKey = (c) => `${c.value}|${c.currency || (c.dollar ? '$' : '')}`;
function distinct(cands) {
  const seen = new Map();
  for (const c of cands) if (!seen.has(amountKey(c))) seen.set(amountKey(c), c);
  return [...seen.values()];
}
const optionOf = (c) => ({ value: c.value, currency: c.currency || null, dollar: !!c.dollar });

// One clear amount whose number format allows more than one reading: ask.
function formatQuestion(c, base) {
  const options = c.readings.map((value) => ({ ...optionOf(c), value }));
  return {
    ...base, value: null, confidence: CONFIDENCE.AMBIGUOUS, options: options.map((o) => o.value), optionDetails: options, chosen: [c],
    formatUnclear: !c.symbolMisread, symbolMisread: !!c.symbolMisread, ocrCorrected: !!c.ocrCorrected,
  };
}

function pickAmount(cands, source) {
  const balances = cands.filter((c) => c.role === 'balance');
  const tx = cands.filter((c) => c.role === 'transaction');
  const unlabelled = cands.filter((c) => c.role === 'unlabelled');
  const cap = (conf) => (source === SOURCE.SCREENSHOT && conf === CONFIDENCE.HIGH ? CONFIDENCE.MEDIUM : conf);
  const balance = balances.length ? balances[0].value : null;
  const ignored = cands.filter((c) => c.role === 'due' || c.role === 'secondary').map((c) => c.value);
  const base = { balance, ignored, optionDetails: [] };

  const txDistinct = distinct(tx);
  if (txDistinct.length === 1) {
    // A different unlabelled number next to a clear transaction amount is just noise
    // (e.g. a reward amount); the labelled one wins.
    const c = txDistinct[0];
    if (c.formatAmbiguous) return { ...formatQuestion(c, base), bare: !!c.bare };
    const chosen = tx.filter((x) => amountKey(x) === amountKey(c));
    // A digit repaired from OCR, or a number read without any symbol, is never more than "check".
    const weak = chosen.every((x) => x.ocrCorrected || x.bare);
    return { ...base, value: c.value, confidence: weak ? CONFIDENCE.LOW : cap(CONFIDENCE.HIGH), options: [], chosen, bare: chosen.every((x) => x.bare), ocrCorrected: chosen.some((x) => x.ocrCorrected) };
  }
  if (txDistinct.length > 1) {
    const all = distinct([...tx, ...unlabelled]);
    return { ...base, value: null, confidence: CONFIDENCE.AMBIGUOUS, options: [...new Set(all.map((c) => c.value))], optionDetails: all.map(optionOf), chosen: all };
  }

  const unDistinct = distinct(unlabelled);
  if (unDistinct.length === 1) {
    const c = unDistinct[0];
    const bare = unlabelled.every((x) => x.bare);
    if (c.formatAmbiguous) return { ...formatQuestion(c, base), bare };
    const ocrCorrected = unlabelled.some((x) => x.ocrCorrected);
    return { ...base, value: c.value, confidence: bare || ocrCorrected ? CONFIDENCE.LOW : cap(CONFIDENCE.MEDIUM), options: [], bare, ocrCorrected, chosen: unlabelled };
  }
  if (unDistinct.length > 1) {
    return { ...base, value: null, confidence: CONFIDENCE.AMBIGUOUS, options: [...new Set(unDistinct.map((c) => c.value))], optionDetails: unDistinct.map(optionOf), chosen: unDistinct };
  }
  return { ...base, value: null, confidence: CONFIDENCE.MISSING, options: [], chosen: [] };
}

// ── Currency ────────────────────────────────────────────────────────────────────

const UPI_EVIDENCE_RE = /\bUPI\b|\bBHIM\b|[a-z0-9._-]+@(?:ok(?:icici|sbi|hdfcbank|axis)|ybl|ibl|axl|paytm|apl|upi|pt(?:yes|sbi|hdfc|axis)|icici|sbi|hdfcbank|axisbank|kotak|yesbank)\b/i;

/**
 * The currency of the chosen amount: what its own symbol or code says, or the
 * single currency the rest of the message names. A bare "$" or a message that
 * names several currencies is left for the user to choose.
 */
export function resolveCurrency(chosen, text, source) {
  const cap = (c) => (source === SOURCE.SCREENSHOT && c === CONFIDENCE.HIGH ? CONFIDENCE.MEDIUM : c);
  const textCodes = currencyCodesInText(text);
  const own = new Set(chosen.map((c) => c.currency).filter(Boolean));
  const bareDollar = chosen.some((c) => c.dollar && !c.currency);
  const dollarFromText = DOLLAR_CODES.filter((code) => textCodes.has(code));

  if (bareDollar) {
    // "$" is shared by many currencies: only the message itself can settle which.
    const dollars = new Set([...own].filter((c) => DOLLAR_CODES.includes(c)));
    dollarFromText.forEach((c) => dollars.add(c));
    if (dollars.size === 1 && own.size <= 1 && (!own.size || dollars.has([...own][0]))) {
      return { value: [...dollars][0], confidence: CONFIDENCE.MEDIUM, options: [], symbol: '$' };
    }
    const options = [...new Set([...own, ...(dollars.size ? dollars : DOLLAR_CODES)])];
    return { value: null, confidence: CONFIDENCE.AMBIGUOUS, options, symbol: '$' };
  }
  if (own.size === 1) {
    const unmarked = chosen.some((c) => !c.currency);
    const value = [...own][0];
    if (unmarked && [...textCodes].some((c) => c !== value)) {
      return { value: null, confidence: CONFIDENCE.AMBIGUOUS, options: [...new Set([value, ...textCodes])] };
    }
    return { value, confidence: cap(CONFIDENCE.HIGH), options: [] };
  }
  if (own.size > 1) return { value: null, confidence: CONFIDENCE.AMBIGUOUS, options: [...own] };
  if (!chosen.length) return { value: null, confidence: CONFIDENCE.MISSING, options: [] };
  // The amount itself has no symbol ("debited by 500.0"): use the one currency the message names.
  if (textCodes.size === 1) return { value: [...textCodes][0], confidence: CONFIDENCE.MEDIUM, options: [] };
  if (textCodes.size > 1) return { value: null, confidence: CONFIDENCE.AMBIGUOUS, options: [...textCodes] };
  // No currency written anywhere, but it is a UPI payment: UPI moves Indian rupees only.
  // Marked for checking, since it is inferred rather than read.
  if (UPI_EVIDENCE_RE.test(text)) return { value: 'INR', confidence: CONFIDENCE.MEDIUM, options: [], fromUpi: true };
  return { value: null, confidence: CONFIDENCE.MISSING, options: [] };
}

// ── Transaction kind ────────────────────────────────────────────────────────────

const OTP_RE = /\b(?:otp|one[- ]time password|verification code)\b/;
const FAILED_RE = /\b(?:failed|failure|declined|unsuccessful|not successful|could not be (?:processed|completed)|(?:was|has been|is) rejected|insufficient (?:funds|balance))\b/;
const REQUEST_RE = /\b(?:has requested|have requested|requested (?:money|payment|rs|inr|eur|usd|gbp|₹|€|£|\$)|requesting (?:money|payment|rs|inr|eur|usd|gbp|₹|€|£|\$)|collect request|payment request|is requesting)\b/;
const UPCOMING_RE = /\b(?:will be (?:auto[- ]?)?(?:debited|deducted|charged|credited|processed)|is scheduled|scheduled (?:for|on)|due (?:on|by)|mandate (?:is )?(?:created|registered|set up|approved))\b/;
const REMINDER_RE = /\b(?:min(?:imum)? (?:amount |amt )?due|total (?:amount |amt )?due|amount due|payment due|bill (?:is )?generated|statement (?:is )?(?:generated|ready)|reminder|due date)\b/;
const REFUND_RE = /\b(?:refund(?:ed)?|reversal|reversed|reverted|credited back|chargeback)\b/;
const CARD_BILL_PAYMENT_RE = /\b(?:payment|amount)\b[^.\n]{0,50}\breceived\b[^.\n]{0,40}\b(?:towards|for|on|against) (?:your )?(?:\w+ )?(?:bank )?(?:credit )?card\b|\breceived towards your\b[^.\n]{0,30}\bcard\b|\bcredited to your (?:\w+ )?(?:bank )?credit card\b/;

const DEBIT_VERBS = [
  /\bdebited\b/g,
  /\bspent\b/g,
  /\byou (?:have )?paid\b/g,
  /\bpaid (?:to|successfully|via|using|from|for|at)\b/g,
  /\bpayment (?:successful|completed|done)\b/g,
  /\bpaid\b(?!\s+you\b)/g,
  /\bsent\b(?!\s+you\b)/g,
  /\bwithdrawn\b/g,
  /\bwithdrawal\b/g,
  /\bdeducted\b/g,
  /\bcharged\b/g,
  /\bpurchase(?:d)?\b/g,
  /\b(?:trf|transfer(?:red)?) to\b/g,
  /\b(?:txn|transaction) of\b/g,
  /\busing your\b[^.\n]{0,40}\bcard\b/g,
  /\b(?:a\/c|acct|account)\b[^.\n]{0,25}\bdr\b/g,
];
const CREDIT_VERBS = [
  /\bcredited\b/g,
  /\breceived\b/g,
  /\bdeposited\b/g,
  /\bmoney received\b/g,
  /\b(?:paid|sent) you\b/g,
  /\badded to your\b/g,
  /\b(?:a\/c|acct|account)\b[^.\n]{0,25}\bcr\b/g,
];

function verbHits(lower, verbs) {
  const hits = [];
  for (const re of verbs) {
    re.lastIndex = 0;
    for (const m of lower.matchAll(re)) hits.push({ index: m.index, text: m[0] });
  }
  return hits.sort((a, b) => a.index - b.index);
}

// Phrases that name the *other* party ("…; SWIGGY credited", "and credited to
// A/c XX9876"), which do not change the direction of the user's own money.
function isCounterpartyCredit(lower, hit) {
  const before = lower.slice(Math.max(0, hit.index - 50), hit.index);
  const after = lower.slice(hit.index, hit.index + 40);
  if (/(?:;|\band\b|&|,)\s*(?:[a-z0-9@._' -]{0,40}\s)?$/.test(before) && !/\byour\b[^;]*$/.test(before)) return true;
  if (/^credited to (?!your\b|(?:a\/?c|acct|account|ac)\b)/.test(after)) return true;
  if (/\bbeneficiary\b|\bpayee\b/.test(after)) return true;
  return false;
}
function isCounterpartyDebit(lower, hit) {
  const after = lower.slice(hit.index, hit.index + 40);
  const before = lower.slice(Math.max(0, hit.index - 40), hit.index);
  if (/^debited from (?!your\b)/.test(after)) return true;
  if (/^sent by\b/.test(after) || /\bsender\b/.test(before)) return true;
  return false;
}

// Payment-app receipts name the other party in a header line with no colon:
// "To RAHUL SHARMA" (money sent) or "From RAHUL SHARMA" (money received), next to
// a status such as "Completed". The details card below repeats both "To:" and
// "From:" (with colons), so only the header decides the direction.
const SCREEN_HEADER_TO_RE = /^to\s+(?!:)[a-z0-9]/i;
const SCREEN_HEADER_FROM_RE = /^from\s+(?!:)[a-z0-9]/i;
const SCREEN_DONE_RE = /^(?:completed|successful|success|payment successful|transaction successful|paid|sent|received|money sent|money received)\b/i;

export function screenHeaderKind(text) {
  const lines = String(text || '').split('\n').slice(0, 8);
  const to = lines.filter((l) => SCREEN_HEADER_TO_RE.test(l)).length;
  const from = lines.filter((l) => SCREEN_HEADER_FROM_RE.test(l)).length;
  if (to + from !== 1) return null; // none, or both: do not decide
  if (!String(text).split('\n').some((l) => SCREEN_DONE_RE.test(l))) return null;
  return { kind: to ? KIND.DEBIT : KIND.CREDIT, confidence: CONFIDENCE.MEDIUM, fromHeader: true };
}

export function classifyKind(text) {
  const lower = text.toLowerCase();
  if (!lower.trim()) return { kind: KIND.UNKNOWN, confidence: CONFIDENCE.MISSING };
  if (OTP_RE.test(lower)) return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.OTP };

  const isRefund = REFUND_RE.test(lower);
  if (FAILED_RE.test(lower)) {
    // "Refund for your failed transaction has been credited" is a real refund.
    if (isRefund && /\b(?:credited|reversed|refunded|reverted)\b/.test(lower) && !/\b(?:will|to|shall) be\b/.test(lower)) {
      return { kind: KIND.REFUND, confidence: CONFIDENCE.HIGH, refundForFailed: true };
    }
    return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.FAILED };
  }
  if (REQUEST_RE.test(lower)) return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.REQUEST };
  if (isRefund && /\b(?:will be|to be) (?:credited|processed|refunded)\b|\brefund (?:has been |is )?(?:initiated|processed)\b(?![^.\n]*\bcredited\b)/.test(lower)) {
    return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.REFUND_PENDING };
  }
  if (UPCOMING_RE.test(lower)) return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.UPCOMING };
  if (CARD_BILL_PAYMENT_RE.test(lower)) return { kind: KIND.TRANSFER, confidence: CONFIDENCE.MEDIUM, transferType: 'card_payment' };

  const debits = verbHits(lower, DEBIT_VERBS);
  const credits = verbHits(lower, CREDIT_VERBS);

  if (isRefund) {
    // A refund also says "credited"; only a debit verb makes it unclear.
    const realDebits = debits.filter((h) => !isCounterpartyDebit(lower, h) && !/^(?:txn|transaction) of$|^purchased?$/.test(h.text));
    if (realDebits.length) return { kind: KIND.UNKNOWN, confidence: CONFIDENCE.AMBIGUOUS, conflict: 'refund_and_debit' };
    return { kind: KIND.REFUND, confidence: CONFIDENCE.HIGH };
  }

  if (!debits.length && !credits.length) {
    if (REMINDER_RE.test(lower)) return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.REMINDER };
    if (/\b(?:bal(?:ance)?|avl|available)\b/.test(lower) && !/\b(?:paid|payment|txn|transaction|spent|purchase)\b/.test(lower)) {
      return { kind: KIND.UNKNOWN, notTransaction: NOT_TRANSACTION_REASON.BALANCE_ONLY };
    }
    return { kind: KIND.UNKNOWN, confidence: CONFIDENCE.MISSING };
  }

  const firstDebit = debits[0];
  const firstCredit = credits[0];
  let kind;
  if (firstDebit && (!firstCredit || firstDebit.index < firstCredit.index)) kind = KIND.DEBIT;
  else kind = KIND.CREDIT;

  const others = kind === KIND.DEBIT
    ? credits.filter((h) => !isCounterpartyCredit(lower, h))
    : debits.filter((h) => !isCounterpartyDebit(lower, h));
  if (others.length) {
    // Both directions are described and neither is clearly about the other party: ask.
    return { kind: KIND.UNKNOWN, confidence: CONFIDENCE.AMBIGUOUS, conflict: 'debit_and_credit' };
  }

  const strong = (kind === KIND.DEBIT ? debits : credits).some((h) => !/\b(?:dr|cr)$/.test(h.text));
  const result = { kind, confidence: strong ? CONFIDENCE.HIGH : CONFIDENCE.MEDIUM };
  if (kind === KIND.DEBIT && /\batm\b|\bcash withdrawal\b/.test(lower)) result.atm = true;
  if (/\bself\b|\bown account\b|\bto self\b/.test(lower)) result.selfTransfer = true;
  return result;
}

// ── Merchant / counterparty ─────────────────────────────────────────────────────

const STOP_AFTER = String.raw`(?=\s+(?:on|via|using|ref\w*|upi|txn|for|avl|avail\w*|from|to|in|not you|dated|bal\w*|info|sms|call|has|have|is|was|been|towards|against)\b|\s*[;,(|)]|\.(?:\s|$)|\s*$|\s+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\s*\n)`;

const MERCHANT_DEBIT_PATTERNS = [
  { re: /\bupi\/(?:p2[am]|dr)\/\d+\/([^/\n]{2,40}?)(?=\/|\s+not\b|\s+sms\b|\s*$|\n)/i, confidence: CONFIDENCE.HIGH },
  { re: /;\s*([^;.\n]{2,40}?)\s+credited\b/i, confidence: CONFIDENCE.HIGH },
  { re: new RegExp(String.raw`\b(?:paid to|sent to|payment to|paid successfully to|trf to|transfer(?:red)? to)\s*:?\s+(?:vpa\s+)?([^\n]{2,50}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.HIGH },
  { re: new RegExp(String.raw`\b(?:spent|purchase|txn|transaction|used|using|charged)\b[^\n]{0,60}?\bat\s+([A-Za-z0-9][^\n]{1,45}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.HIGH },
  { re: new RegExp(String.raw`\bat\s+([A-Za-z][^\n]{1,45}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.MEDIUM },
  { re: new RegExp(String.raw`\bto\s+(?:vpa\s+)?([^\n]{2,50}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.MEDIUM },
];
const MERCHANT_CREDIT_PATTERNS = [
  { re: /\bupi\/(?:p2a|cr)\/\d+\/([^/\n]{2,40}?)(?=\/|\s+not\b|\s+sms\b|\s*$|\n)/i, confidence: CONFIDENCE.HIGH },
  { re: new RegExp(String.raw`\breceived from\s*:?\s+(?:vpa\s+)?([^\n]{2,50}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.HIGH },
  { re: /(?:^|\n)([A-Za-z][A-Za-z .'-]{1,40}?)\s+(?:paid|sent) you\b/i, confidence: CONFIDENCE.MEDIUM },
  { re: new RegExp(String.raw`\bfrom\s+(?:vpa\s+)?([^\n]{2,50}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.MEDIUM },
  { re: new RegExp(String.raw`\bby\s+(?:vpa\s+)?([A-Za-z][^\n]{1,50}?)${STOP_AFTER}`, 'i'), confidence: CONFIDENCE.MEDIUM },
];

// Lines in a screenshot whose value is on the same line or the next one.
const SCREEN_DEBIT_LABEL = /^(?:paid to|sent to|payment to|paid successfully to|to)\s*:?\s*(.*)$/i;
const SCREEN_CREDIT_LABEL = /^(?:received from|money received from|from)\s*:?\s*(.*)$/i;

const OWN_ACCOUNT_RE = /^(?:your\s+|my\s+)?(?:a\/?c\b|acct\b|account\b|card\b|ac\s|xx|x\d|\*+\d|\d{4,}$)|\b(?:bank\b[^\n]*\b(?:a\/?c|card|account|ac)\b|a\/c\s*(?:no\.?)?\s*[x*]+\d)/i;

export function cleanMerchant(raw) {
  if (!raw) return null;
  let m = String(raw)
    .replace(/^\s*(?:vpa|upi id|upi)\s*[:-]?\s*/i, '')
    .replace(/\s+(?:on|ref\w*|upi|via|using|not you\??)\s*$/i, '')
    .replace(/[\s.,;:|\-–()]+$/g, '')
    .replace(/^[\s.,;:|\-–()]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (m.length < 2 || m.length > 50) return null;
  if (OWN_ACCOUNT_RE.test(m)) return null;
  if (/^(?:₹|rs\.?|inr|€|eur|£|gbp|usd|us\$|[ca]\$|cad|aud|chf|\$)\s*\d/i.test(m) || /^[\d\s,./:'-]+\s*(?:₹|€|£|\$|inr|eur|gbp|usd)?$/i.test(m)) return null;
  if (/^(?:you|your|self|the|a|an|me|us|completed|successful|success|pending)$/i.test(m)) return null;
  return m;
}

function merchantFromLines(lines, kind) {
  const label = kind === KIND.CREDIT || kind === KIND.REFUND ? SCREEN_CREDIT_LABEL : SCREEN_DEBIT_LABEL;
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(label);
    if (!m) continue;
    const sameLine = cleanMerchant(m[1].replace(/\s{2,}.*$/, ''));
    if (sameLine) return sameLine;
    const next = cleanMerchant(lines[i + 1]);
    if (next && !/^(?:[₹Z€£$]\s?)?[0-9][0-9.,' ]*(?:\s?[€£$])?$/.test(next)) return next;
  }
  return null;
}

export function extractMerchant(text, kind, { source = SOURCE.SMS } = {}) {
  if (kind === KIND.UNKNOWN || kind === KIND.TRANSFER) {
    // Direction unknown: "to X" vs "from X" cannot be trusted either way.
    return { value: null, confidence: CONFIDENCE.MISSING };
  }
  const cap = (c) => (source === SOURCE.SCREENSHOT && c === CONFIDENCE.HIGH ? CONFIDENCE.MEDIUM : c);
  if (source === SOURCE.SCREENSHOT) {
    const fromLines = merchantFromLines(text.split('\n'), kind);
    if (fromLines) return { value: fromLines, confidence: CONFIDENCE.MEDIUM };
  }
  const patterns = kind === KIND.DEBIT ? MERCHANT_DEBIT_PATTERNS : MERCHANT_CREDIT_PATTERNS;
  for (const { re, confidence } of patterns) {
    const global = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    for (const m of text.matchAll(global)) {
      const value = cleanMerchant(m[1]);
      if (value) return { value, confidence: cap(confidence) };
    }
  }
  return { value: null, confidence: CONFIDENCE.MISSING };
}

// ── Dates ───────────────────────────────────────────────────────────────────────

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';

const DATE_PATTERNS = [
  { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g, map: (m) => ({ y: +m[1], mo: +m[2], d: +m[3], iso: true }) },
  { re: /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d/.-]\d)/g, map: (m) => ({ a: +m[1], b: +m[2], y: +m[3], numeric: true }) },
  { re: new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?[\s/.,-]*${MONTH_RE}[\s/.,'-]*(\d{4}|\d{2})(?![\d:])`, 'gi'), map: (m) => ({ d: +m[1], mo: MONTHS[m[2].toLowerCase()], y: +m[3] }) },
  { re: new RegExp(String.raw`\b${MONTH_RE}\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?![\d:])`, 'gi'), map: (m) => ({ d: +m[2], mo: MONTHS[m[1].toLowerCase()], y: +m[3] }) },
];
// Day and month without a year ("12 Dec, 10:30 am" on this year's receipts).
const PARTIAL_DATE_PATTERNS = [
  { re: new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?[\s-]*${MONTH_RE}\b`, 'gi'), map: (m) => ({ d: +m[1], mo: MONTHS[m[2].toLowerCase()] }) },
  { re: new RegExp(String.raw`\b${MONTH_RE}\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!:)`, 'gi'), map: (m) => ({ d: +m[2], mo: MONTHS[m[1].toLowerCase()] }) },
];
const TIME_RE = /(?<![\d.])(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?(?![\d])/gi;

const fullYear = (y) => (y < 100 ? 2000 + y : y);
const validYmd = (y, mo, d) => {
  if (!(y >= 2000 && y <= 2099 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return false;
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
};

function findTimeNear(text, start, end) {
  let best = null;
  // Blank out the date itself so "2026-12-12:10:00" does not read "12:10" as the time.
  const masked = text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
  for (const m of masked.matchAll(TIME_RE)) {
    const dist = m.index >= end ? m.index - end : start - (m.index + m[0].length);
    if (dist > 40 || dist < -1) continue;
    let h = +m[1];
    const min = +m[2];
    const ap = m[4] && m[4].toLowerCase();
    if (min > 59 || h > 23) continue;
    if (ap) {
      if (h < 1 || h > 12) continue;
      if (ap === 'pm' && h !== 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
    }
    if (!best || dist < best.dist) best = { h, min, dist };
  }
  return best;
}

export function extractDate(text, { now = new Date() } = {}) {
  const found = [];
  const taken = [];
  for (const { re, map } of DATE_PATTERNS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const s = m.index;
      const e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      const raw = map(m);
      let y;
      let mo;
      let d;
      let swapped = false;
      let bothOrders = false;
      if (raw.numeric) {
        y = fullYear(raw.y);
        // Indian bank convention is day/month. Month/day only when day/month is impossible.
        if (validYmd(y, raw.b, raw.a)) { d = raw.a; mo = raw.b; } else if (validYmd(y, raw.a, raw.b)) { d = raw.b; mo = raw.a; swapped = true; } else continue;
        // 05/12 is 5 December in India and Europe but 12 May in the US.
        bothOrders = !swapped && raw.a !== raw.b && validYmd(y, raw.a, raw.b);
      } else {
        y = fullYear(raw.y); mo = raw.mo; d = raw.d;
        if (!validYmd(y, mo, d)) continue;
      }
      taken.push([s, e]);
      found.push({ y, mo, d, start: s, end: e, swapped, bothOrders });
    }
  }
  const notes = [];
  let confidence = CONFIDENCE.HIGH;
  if (!found.length) {
    for (const { re, map } of PARTIAL_DATE_PATTERNS) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const raw = map(m);
        // The most recent such day that is not in the future.
        let y = now.getFullYear();
        if (new Date(y, raw.mo - 1, raw.d) - now > 86_400_000) y -= 1;
        if (!validYmd(y, raw.mo, raw.d)) continue;
        found.push({ y, mo: raw.mo, d: raw.d, start: m.index, end: m.index + m[0].length, swapped: false });
      }
    }
    if (found.length) { confidence = CONFIDENCE.MEDIUM; notes.push('year_assumed'); }
  }
  if (!found.length) return { value: null, confidence: CONFIDENCE.MISSING, notes: [] };

  found.sort((a, b) => a.start - b.start);
  const first = found[0];
  const distinct = new Set(found.map((f) => `${f.y}-${f.mo}-${f.d}`));
  if (distinct.size > 1) { confidence = CONFIDENCE.MEDIUM; notes.push('multiple_dates'); }
  if (first.swapped) { confidence = CONFIDENCE.MEDIUM; notes.push('month_day_order'); }

  const time = findTimeNear(text, first.start, first.end);
  const date = time
    ? new Date(first.y, first.mo - 1, first.d, time.h, time.min, 0, 0)
    : new Date(first.y, first.mo - 1, first.d);

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOnly = new Date(first.y, first.mo - 1, first.d);
  const dayDiff = Math.round((dayOnly - today) / 86_400_000);
  if (dayDiff > 1) { confidence = CONFIDENCE.LOW; notes.push('future'); }
  else if (dayDiff < -366) { if (confidence === CONFIDENCE.HIGH) confidence = CONFIDENCE.MEDIUM; notes.push('old'); }

  return { value: date.toISOString(), hasTime: !!time, confidence, notes, bothOrders: !!first.bothOrders };
}

// ── References, payment method, account ─────────────────────────────────────────

const REF_RE = /\b(upi\s*(?:ref(?:erence)?|txn|transaction)?\s*(?:no\.?|number|id)?|utr(?:\s*no\.?)?|rrn|ref(?:erence)?\s*(?:no\.?|number|id)?|refno|txn\s*(?:id|no\.?|ref(?:\s*no\.?)?)|transaction\s*(?:id|ref(?:erence)?(?:\s*no\.?)?|no\.?|number)|imps\s*ref(?:\s*no\.?)?|google\s+transaction\s+id|order\s*id)\s*[:.#-]?\s*([A-Za-z0-9]{6,35})(?![A-Za-z0-9@])/gi;

export function extractReferences(text) {
  const refs = [];
  const push = (token, label) => {
    const t = token.toUpperCase();
    const digits = (t.match(/\d/g) || []).length;
    if (digits < 6) return;
    if (/^(?:NUMBER|DETAILS|DISPUTE|BLOCK)$/.test(t)) return;
    if (!refs.some((r) => r.value === t)) refs.push({ value: t, label: label.toLowerCase().replace(/\s+/g, ' ').trim() });
  };
  for (const m of text.matchAll(/\bupi\/(?:p2[am]|dr|cr)\/(\d{9,18})/gi)) push(m[1], 'upi');
  REF_RE.lastIndex = 0;
  for (const m of text.matchAll(REF_RE)) push(m[2], m[1]);
  // A 12-digit UPI RRN / UTR is the most reliable identifier; put it first.
  refs.sort((a, b) => Number(/^\d{12}$/.test(b.value)) - Number(/^\d{12}$/.test(a.value)));
  return refs;
}

export function detectPaymentMethod(text) {
  const l = text.toLowerCase();
  let app = null;
  if (/\bgoogle pay\b|\bgpay\b|\bg pay\b/.test(l)) app = 'Google Pay';
  else if (/\bphonepe\b|\bphone pe\b/.test(l)) app = 'PhonePe';
  else if (/\bpaytm\b/.test(l)) app = 'Paytm';
  else if (/\bbhim\b/.test(l)) app = 'BHIM';
  else if (/\bamazon pay\b/.test(l)) app = 'Amazon Pay';
  let method = null;
  const card = /\bcard\b/.test(l);
  if (/\bupi\b|\bvpa\b|[a-z0-9._-]+@[a-z]{2,}\b/.test(l) || (app && !card)) method = 'UPI';
  else if (/\bcredit card\b/.test(l)) method = 'Credit card';
  else if (/\bdebit card\b/.test(l)) method = 'Debit card';
  else if (/\bcard\b/.test(l)) method = 'Card';
  else if (/\bneft\b/.test(l)) method = 'NEFT';
  else if (/\bimps\b/.test(l)) method = 'IMPS';
  else if (/\brtgs\b/.test(l)) method = 'RTGS';
  else if (/\batm\b/.test(l)) method = 'ATM';
  else if (/\bnet ?banking\b/.test(l)) method = 'Net banking';
  else if (/\bwallet\b/.test(l)) method = 'Wallet';
  if (method !== 'UPI') app = null; // "AMAZON PAY INDIA" on a card statement is a merchant, not the app used
  return { method, app };
}

export function extractAccountHint(text) {
  const m = text.match(/\b(?:a\/?c|acct|account|card)\b[^\n\d]{0,25}?(?:[xX*•]+\s?)(\d{3,6})\b/)
    || text.match(/\b(?:card|a\/?c|acct)\s+(?:ending|no\.?)\s*(?:with|in)?\s*[:-]?\s*(\d{4})\b/i)
    || text.match(/[xX*•]{2,}(\d{4})\b/);
  return m ? m[1].slice(-4) : null;
}

// ── Public entry point ──────────────────────────────────────────────────────────

const KIND_TO_TYPE = { [KIND.DEBIT]: 'expense', [KIND.CREDIT]: 'income' };

/**
 * Parse one message or OCR text.
 * @param {string} rawText
 * @param {{ source?: 'sms'|'screenshot', now?: Date }} [options]
 * @returns {{
 *   source: string, status: string, kind: string, notTransaction: string|null,
 *   fields: {
 *     type: { value: 'expense'|'income'|null, confidence: string },
 *     amount: { value: number|null, confidence: string, options: number[],
 *               optionDetails: { value: number, currency: string|null, dollar: boolean }[] },
 *     currency: { value: string|null, confidence: string, options: string[] },
 *     merchant: { value: string|null, confidence: string },
 *     date: { value: string|null, confidence: string, hasTime?: boolean },
 *     references: string[], paymentMethod: string|null, app: string|null,
 *     balance: number|null, account: string|null,
 *   },
 *   flags: string[], text: string,
 * }}
 */
export function parseTransaction(rawText, { source = SOURCE.SMS, now = new Date() } = {}) {
  const text = normalizeText(rawText);
  const empty = {
    source,
    status: STATUS.EMPTY,
    kind: KIND.UNKNOWN,
    notTransaction: null,
    fields: {
      type: { value: null, confidence: CONFIDENCE.MISSING },
      amount: { value: null, confidence: CONFIDENCE.MISSING, options: [], optionDetails: [] },
      currency: { value: null, confidence: CONFIDENCE.MISSING, options: [] },
      merchant: { value: null, confidence: CONFIDENCE.MISSING },
      date: { value: null, confidence: CONFIDENCE.MISSING },
      references: [],
      paymentMethod: null,
      app: null,
      balance: null,
      account: null,
    },
    flags: [],
    text,
    evidence: { amounts: [], ocrCorrections: [], direction: null },
  };
  if (!text || !/[0-9]/.test(text)) return empty;

  const flags = [];
  let kindInfo = classifyKind(text);
  if (source === SOURCE.SCREENSHOT && kindInfo.kind === KIND.UNKNOWN && !kindInfo.notTransaction && !kindInfo.conflict) {
    kindInfo = screenHeaderKind(text) || kindInfo;
  }
  // Screenshot amount lines are repaired for common OCR slips; the rest of the
  // text (merchant, IDs, dates) is read exactly as recognised.
  const repair = source === SOURCE.SCREENSHOT ? repairOcrAmountLines(text) : { text, corrected: [] };
  const candidates = findAmountCandidates(repair.text, { source, corrected: repair.corrected });
  const amount = pickAmount(candidates, source);
  const currency = resolveCurrency(amount.chosen, repair.text, source);
  const date = extractDate(text, { now });
  const refs = extractReferences(text);
  const { method, app } = detectPaymentMethod(text);
  const merchant = extractMerchant(text, kindInfo.kind, { source });

  if (amount.bare && !amount.symbolMisread) flags.push('amount_without_currency');
  if (amount.formatUnclear) flags.push('amount_format_unclear');
  if (amount.symbolMisread) flags.push('amount_symbol_misread');
  if (amount.ocrCorrected) flags.push('amount_ocr_corrected');
  if (currency.fromUpi) flags.push('currency_from_upi');
  if (currency.confidence === CONFIDENCE.AMBIGUOUS) flags.push(currency.symbol === '$' ? 'currency_dollar_unclear' : 'currency_unclear');
  const txCodes = new Set(candidates.filter((c) => c.role === 'transaction' && c.currency).map((c) => c.currency));
  if (txCodes.size > 1) flags.push('multiple_currencies');
  if (amount.balance != null) flags.push('balance_ignored');
  if (kindInfo.conflict) flags.push(kindInfo.conflict);
  if (kindInfo.kind === KIND.REFUND) flags.push('refund');
  if (kindInfo.kind === KIND.TRANSFER) flags.push(kindInfo.transferType || 'transfer');
  if (kindInfo.atm) flags.push('atm');
  if (kindInfo.selfTransfer) flags.push('self_transfer');
  if (/\bpending\b|\bprocessing\b|\bin progress\b/i.test(text)) flags.push('pending');
  date.notes?.forEach((n) => flags.push(`date_${n}`));
  // A dollar amount with a date like 05/12/2026: the day/month order is a guess.
  const dollarish = currency.symbol === '$' || DOLLAR_CODES.includes(currency.value);
  let dateConfidence = date.confidence;
  if (dollarish && date.bothOrders) {
    flags.push('date_order_unclear');
    if (dateConfidence === CONFIDENCE.HIGH || dateConfidence === CONFIDENCE.MEDIUM) dateConfidence = CONFIDENCE.LOW;
  }

  const typeValue = KIND_TO_TYPE[kindInfo.kind] || null;
  let typeConfidence = typeValue ? kindInfo.confidence : CONFIDENCE.MISSING;
  if (kindInfo.conflict) typeConfidence = CONFIDENCE.AMBIGUOUS;
  if (source === SOURCE.SCREENSHOT && typeConfidence === CONFIDENCE.HIGH) typeConfidence = CONFIDENCE.MEDIUM;
  if (typeValue && flags.includes('pending')) typeConfidence = CONFIDENCE.LOW;

  const result = {
    source,
    status: STATUS.REVIEW,
    kind: kindInfo.kind,
    notTransaction: kindInfo.notTransaction || null,
    fields: {
      type: { value: typeValue, confidence: typeConfidence },
      amount: { value: amount.value, confidence: amount.confidence, options: amount.options, optionDetails: amount.optionDetails },
      currency: { value: currency.value, confidence: currency.confidence, options: currency.options },
      merchant,
      date: { value: date.value, confidence: dateConfidence, hasTime: !!date.hasTime },
      references: refs.map((r) => r.value),
      paymentMethod: method,
      app,
      balance: amount.balance,
      account: extractAccountHint(text),
    },
    flags,
    text,
    // Why these values were chosen. Kept for the review screen and debugging only;
    // it is never saved with the transaction.
    evidence: {
      amounts: candidates.map((c) => ({
        value: c.value,
        currency: c.currency || (c.dollar ? '$' : null),
        role: c.role,
        from: c.bare ? 'line' : c.labelled ? 'label' : 'marker',
        text: repair.text.slice(c.start, c.end),
        ...(c.formatAmbiguous ? { readings: c.readings } : {}),
        ...(c.lookalike ? { lookalike: c.lookalike } : {}),
        ...(c.ocrCorrected ? { ocrCorrected: true } : {}),
      })),
      ocrCorrections: repair.corrected.map(({ from, to }) => ({ from, to })),
      direction: kindInfo.fromHeader ? 'screen_header' : kindInfo.kind === KIND.UNKNOWN ? null : 'wording',
    },
  };

  result.status = computeStatus(result);
  return result;
}

const REQUIRED = ['type', 'amount', 'date'];
const isSettled = (c) => c === CONFIDENCE.HIGH || c === CONFIDENCE.MEDIUM || c === CONFIDENCE.LOW;

export function computeStatus(result) {
  if (result.notTransaction) return STATUS.NOT_TRANSACTION;
  const f = result.fields;
  if (REQUIRED.some((k) => f[k].value == null || !isSettled(f[k].confidence))) return STATUS.NEEDS_INPUT;
  // A currency the user must choose ("$", or two currencies in one message).
  if (f.currency && f.currency.confidence === CONFIDENCE.AMBIGUOUS) return STATUS.NEEDS_INPUT;
  const all = [f.type, f.amount, f.date, f.merchant];
  if (all.every((x) => x.confidence === CONFIDENCE.HIGH) && result.flags.every((fl) => fl === 'balance_ignored')) return STATUS.READY;
  return STATUS.REVIEW;
}
