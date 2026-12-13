// Smart Expense Capture: possible-duplicate detection.
//
// Compares a reviewed capture against saved transactions and returns matches
// for the user to look at. It never blocks a save and never removes anything:
// buying the same coffee twice in a day is legitimate, so the user decides.
//
// Match levels, strongest first:
//   exact    the same bank/UPI reference is already saved
//   likely   same type and amount, same day, same (or unknown) merchant
//   possible same type and amount within a day either side
// Two transactions with different known references are never duplicates.

export const DUPLICATE_LEVEL = Object.freeze({ EXACT: 'exact', LIKELY: 'likely', POSSIBLE: 'possible' });
const ORDER = { exact: 0, likely: 1, possible: 2 };

const localDay = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
};

export const normalizeRef = (r) => String(r || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

export function merchantKey(name) {
  if (!name) return '';
  let s = String(name).toLowerCase().trim();
  if (s.includes('@')) s = s.split('@')[0]; // VPA: use the handle
  s = s.replace(/\b(?:pvt|private|ltd|limited|llp|inc|india|technologies|services|payments?|retail|store|online)\b/g, ' ');
  return s.replace(/[^a-z0-9]/g, '');
}

export function merchantsMatch(a, b) {
  const ka = merchantKey(a);
  const kb = merchantKey(b);
  if (ka.length < 3 || kb.length < 3) return false;
  return ka === kb || ka.startsWith(kb) || kb.startsWith(ka);
}

const refsOf = (tx) => (Array.isArray(tx.captureRefs) ? tx.captureRefs.map(normalizeRef).filter(Boolean) : []);

/**
 * @param {{ type: 'expense'|'income', amount: number, date: string, merchant?: string, references?: string[], currency?: string|null }} candidate
 * @param {Array<object>} transactions saved transactions (amount signed: expenses negative)
 * @returns {Array<{ transaction: object, level: string, reason: string }>}
 */
export function findPossibleDuplicates(candidate, transactions, { limit = 3 } = {}) {
  if (!candidate || !Array.isArray(transactions)) return [];
  const amount = Math.abs(Number(candidate.amount));
  const refs = (candidate.references || []).map(normalizeRef).filter((r) => r.length >= 6);
  const day = candidate.date ? localDay(candidate.date) : null;
  const matches = [];

  for (const tx of transactions) {
    if (!tx || typeof tx !== 'object') continue;
    const txRefs = refsOf(tx);
    const note = String(tx.note || '').toUpperCase();

    if (refs.length && (refs.some((r) => txRefs.includes(r)) || refs.some((r) => r.length >= 10 && note.includes(r)))) {
      matches.push({ transaction: tx, level: DUPLICATE_LEVEL.EXACT, reason: 'same_reference' });
      continue;
    }
    // Both carry references and they differ: provably separate transactions.
    if (refs.length && txRefs.length) continue;

    if (tx.type !== candidate.type) continue;
    // Both say which currency they are in, and they differ: not the same payment.
    if (candidate.currency && tx.currency && candidate.currency !== tx.currency) continue;
    if (!Number.isFinite(amount) || Math.abs(Math.abs(Number(tx.amount)) - amount) > 0.005) continue;
    const txDay = localDay(tx.date);
    if (day == null || txDay == null) continue;
    const gap = Math.abs(txDay - day);
    if (gap > 1) continue;

    // Only a merchant read from a message can rule a match out. A manual entry's
    // note ("Dinner") says nothing about where the money went.
    const sameMerchant = merchantsMatch(candidate.merchant, tx.merchant) || merchantsMatch(candidate.merchant, tx.note);
    const bothCaptured = merchantKey(candidate.merchant).length >= 3 && merchantKey(tx.merchant).length >= 3;
    if (bothCaptured && !sameMerchant) continue; // same amount at a different place

    if (gap === 0) {
      matches.push({ transaction: tx, level: DUPLICATE_LEVEL.LIKELY, reason: sameMerchant ? 'same_amount_day_merchant' : 'same_amount_day' });
    } else {
      matches.push({ transaction: tx, level: DUPLICATE_LEVEL.POSSIBLE, reason: 'same_amount_adjacent_day' });
    }
  }

  return matches.sort((a, b) => ORDER[a.level] - ORDER[b.level]).slice(0, limit);
}
