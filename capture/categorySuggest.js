// Smart Expense Capture: category suggestions and on-device learning.
//
// Suggestions come only from categories the user already has: (1) what the
// user chose for this merchant before, (2) the most common category among
// saved transactions with this merchant, (3) a small built-in keyword map
// that points at the app's existing default categories. Nothing is invented,
// and a suggestion is always just a pre-selected, changeable chip.
//
// Learning is stored locally in AsyncStorage under its own key. It is never
// sent anywhere, and an unreadable value is left untouched.

import { merchantKey } from './duplicates';

export const MERCHANT_MEMORY_KEY = 'smartCapture.merchantCategories.v1';
const MAX_ENTRIES = 500;

// Keyword → existing default category label. Matched against the merchant only.
const KEYWORDS = [
  { category: 'Food', type: 'expense', words: ['swiggy', 'zomato', 'dominos', 'domino', 'pizza', 'mcdonald', 'kfc', 'burger', 'restaurant', 'cafe', 'coffee', 'starbucks', 'chaayos', 'eatsure', 'faasos', 'haldiram', 'bakery', 'dhaba', 'biryani'] },
  { category: 'Groceries', type: 'expense', words: ['bigbasket', 'blinkit', 'zepto', 'grofers', 'dmart', 'jiomart', 'instamart', 'reliancefresh', 'morerretail', 'naturesbasket', 'supermarket', 'kirana', 'grocery', 'milkbasket', 'countrydelight'] },
  { category: 'Travel', type: 'expense', words: ['uber', 'ola', 'olacabs', 'rapido', 'irctc', 'redbus', 'makemytrip', 'goibibo', 'indigo', 'airindia', 'akasaair', 'spicejet', 'vistara', 'cleartrip', 'ixigo', 'dmrc', 'bmrcl', 'metrorail', 'fastag', 'yatra'] },
  { category: 'Shopping', type: 'expense', words: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'tatacliq', 'snapdeal', 'decathlon', 'lifestyle', 'westside', 'croma', 'reliancedigital', 'ikea'] },
  { category: 'Fuel', type: 'expense', words: ['petrol', 'fuel', 'hpcl', 'bpcl', 'iocl', 'indianoil', 'bharatpetroleum', 'hindustanpetroleum', 'shell', 'nayara'] },
  { category: 'Bills', type: 'expense', words: ['airtel', 'jio', 'vodafone', 'vi', 'bsnl', 'electricity', 'bescom', 'mseb', 'mahadiscom', 'tatapower', 'torrentpower', 'tneb', 'gas', 'broadband', 'actfibernet', 'recharge', 'dth', 'tatasky', 'tataplay', 'water'] },
  { category: 'Entertainment', type: 'expense', words: ['netflix', 'hotstar', 'primevideo', 'spotify', 'bookmyshow', 'pvr', 'pvrinox', 'inox', 'youtube', 'sonyliv', 'zee5', 'jiocinema', 'gaana', 'steam', 'playstation'] },
  { category: 'Health', type: 'expense', words: ['apollo', 'pharmacy', 'pharmeasy', 'netmeds', '1mg', 'tata1mg', 'medplus', 'hospital', 'clinic', 'diagnostic', 'practo', 'cultfit', 'medical'] },
  { category: 'Education', type: 'expense', words: ['byju', 'unacademy', 'udemy', 'coursera', 'school', 'college', 'university', 'vedantu', 'physicswallah'] },
];

/**
 * @param {{ merchant?: string, type: 'expense'|'income', categories: string[],
 *           memory?: object, transactions?: object[] }} input
 * @returns {{ category: string, source: 'learned'|'history'|'keyword' } | null}
 */
export function suggestCategory({ merchant, type, categories = [], memory = {}, transactions = [] }) {
  const key = merchantKey(merchant);
  if (!key || key.length < 2 || (type !== 'expense' && type !== 'income')) return null;

  // 1. The user's own past choice for this merchant (custom categories allowed: the user made them).
  const learned = findLearned(memory, key, type);
  if (learned) return { category: learned, source: 'learned' };

  // 2. Saved transactions for the same merchant.
  const counts = new Map();
  for (const tx of transactions) {
    if (!tx || tx.type !== type || !tx.category) continue;
    const k = merchantKey(tx.merchant) || merchantKey(tx.note);
    if (k.length < 3 || key.length < 3) continue;
    if (k === key || k.startsWith(key) || key.startsWith(k)) counts.set(tx.category, (counts.get(tx.category) || 0) + 1);
  }
  if (counts.size) {
    const [category] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return { category, source: 'history' };
  }

  // 3. Built-in keywords, only towards categories that exist.
  for (const group of KEYWORDS) {
    if (group.type !== type || !categories.includes(group.category)) continue;
    if (group.words.some((w) => (w.length <= 3 ? key === w : key.includes(w)))) {
      return { category: group.category, source: 'keyword' };
    }
  }
  return null;
}

function findLearned(memory, key, type) {
  if (!memory || typeof memory !== 'object') return null;
  const exact = memory[`${type}:${key}`];
  if (exact && typeof exact.category === 'string' && exact.category) return exact.category;
  if (key.length < 4) return null;
  for (const [k, v] of Object.entries(memory)) {
    if (!k.startsWith(`${type}:`) || !v || typeof v.category !== 'string') continue;
    const mk = k.slice(type.length + 1);
    if (mk.length >= 4 && (mk.startsWith(key) || key.startsWith(mk))) return v.category;
  }
  return null;
}

// ── Storage ─────────────────────────────────────────────────────────────────────

/** @returns {Promise<{ memory: object, readable: boolean }>} */
export async function loadMerchantMemory(storage) {
  try {
    const raw = await storage.getItem(MERCHANT_MEMORY_KEY);
    if (raw == null) return { memory: {}, readable: true };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { memory: {}, readable: false };
    return { memory: parsed, readable: true };
  } catch {
    return { memory: {}, readable: false };
  }
}

/**
 * Remember the category the user confirmed for a merchant. Skipped (returns
 * false) when the stored memory cannot be read, so it is never overwritten.
 */
export async function rememberMerchantCategory(storage, { merchant, type, category }, { now = Date.now() } = {}) {
  const key = merchantKey(merchant);
  if (!key || key.length < 2 || !category || (type !== 'expense' && type !== 'income')) return false;
  const { memory, readable } = await loadMerchantMemory(storage);
  if (!readable) return false;
  const id = `${type}:${key}`;
  const prev = memory[id];
  const next = { ...memory, [id]: { category: String(category).trim(), count: (prev?.count || 0) + 1, updatedAt: now } };
  const ids = Object.keys(next);
  if (ids.length > MAX_ENTRIES) {
    ids.sort((a, b) => (next[a].updatedAt || 0) - (next[b].updatedAt || 0))
      .slice(0, ids.length - MAX_ENTRIES)
      .forEach((old) => { delete next[old]; });
  }
  await storage.setItem(MERCHANT_MEMORY_KEY, JSON.stringify(next));
  return true;
}
