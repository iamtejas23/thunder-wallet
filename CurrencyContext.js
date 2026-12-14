import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ── Currency display preference ────────────────────────────────────────────────
//
// Thunder Wallet stores every amount as a plain number with no currency attached.
// The selected currency is a DISPLAY preference only: changing it never converts,
// rewrites or rescales any stored record. Everything here is offline.

export const CURRENCY_KEY = 'currencyCode';
export const DEFAULT_CURRENCY = 'INR';

// `locale` picks grouping and sign placement for each currency (en-IN uses lakh
// grouping, en-CH uses ’ separators). All locales use "." as the decimal mark so
// the numbers shown match what users type into the amount fields. `symbol`
// overrides the ICU symbol so CAD/AUD always show as C$/A$ on every device.
export const CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', region: 'India', locale: 'en-IN', presets: [10000, 20000, 30000, 50000, 75000, 100000] },
  { code: 'EUR', symbol: '€', name: 'Euro', region: 'Eurozone', locale: 'en-IE', presets: [500, 1000, 1500, 2000, 3000, 5000] },
  { code: 'USD', symbol: '$', name: 'US Dollar', region: 'United States', locale: 'en-US', presets: [500, 1000, 2000, 3000, 5000, 10000] },
  { code: 'GBP', symbol: '£', name: 'British Pound', region: 'United Kingdom', locale: 'en-GB', presets: [500, 1000, 1500, 2000, 3000, 5000] },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', region: 'Switzerland', locale: 'en-CH', presets: [1000, 2000, 3000, 4000, 5000, 8000] },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', region: 'Canada', locale: 'en-CA', presets: [500, 1000, 2000, 3000, 5000, 10000] },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', region: 'Australia', locale: 'en-AU', presets: [500, 1000, 2000, 3000, 5000, 10000] },
];

const BY_CODE = Object.fromEntries(CURRENCIES.map((c) => [c.code, c]));

export function isSupportedCurrency(code) {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(BY_CODE, code);
}

export function getCurrencyInfo(code) {
  return BY_CODE[code] || BY_CODE[DEFAULT_CURRENCY];
}

// ── Module state (so non-React code such as notifications can format too) ───────

let currentCode = DEFAULT_CURRENCY;
const listeners = new Set();

export function getCurrencyCode() { return currentCode; }
export function getCurrencySymbol() { return getCurrencyInfo(currentCode).symbol; }

function applyCode(code) {
  if (!isSupportedCurrency(code) || code === currentCode) return;
  currentCode = code;
  listeners.forEach((fn) => { try { fn(code); } catch {} });
}

// ── Formatting ─────────────────────────────────────────────────────────────────

const formatterCache = new Map();

function getFormatter(info, maximumFractionDigits, compact) {
  const key = `${info.code}|${maximumFractionDigits}|${compact ? 1 : 0}`;
  let fmt = formatterCache.get(key);
  if (fmt === undefined) {
    const options = { style: 'currency', currency: info.code, maximumFractionDigits };
    if (maximumFractionDigits === 0) options.minimumFractionDigits = 0;
    if (compact) { options.notation = 'compact'; options.minimumFractionDigits = 0; }
    try {
      fmt = new Intl.NumberFormat(info.locale, options);
    } catch {
      try { fmt = new Intl.NumberFormat('en-US', options); } catch { fmt = null; }
    }
    formatterCache.set(key, fmt);
  }
  return fmt;
}

// Pure-JS fallback for engines without full Intl support. Keeps the sign, the
// symbol and western grouping so nothing renders as NaN or blank.
function fallbackFormat(value, info, fractionDigits) {
  const abs = Math.abs(value);
  const [int, frac] = abs.toFixed(fractionDigits).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sep = /^[A-Z]+$/.test(info.symbol) ? ' ' : '';
  return `${value < 0 ? '-' : ''}${info.symbol}${sep}${grouped}${frac ? `.${frac}` : ''}`;
}

// True when the amount has a non-zero fractional part at 2-decimal precision.
export function hasFraction(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return false;
  return Math.round(Math.abs(n) * 100) % 100 !== 0;
}

/**
 * Format an amount in the selected (or given) currency.
 *  - maximumFractionDigits: 2 (default), 0 for whole units, or 'auto'
 *    (no decimals for whole amounts, 2 when the amount has cents/paise)
 *  - compact: short form (₹12.3L, €1.5M, $45K) for tight UI such as charts
 * Never mutates or converts the value; non-finite input renders as zero.
 */
export function formatMoney(value, { code, maximumFractionDigits = 2, compact = false } = {}) {
  const info = getCurrencyInfo(code || currentCode);
  let n = Number(value);
  if (!Number.isFinite(n)) n = 0;

  let digits = maximumFractionDigits;
  if (digits === 'auto') digits = hasFraction(n) ? 2 : 0;
  if (compact) digits = Math.abs(n) >= 1000 ? 1 : 0;

  // Avoid "-₹0.00" for values that round to zero (and for -0).
  const factor = 10 ** digits;
  if (Math.round(Math.abs(n) * factor) === 0) n = 0;

  const fmt = getFormatter(info, digits, compact);
  if (!fmt) return fallbackFormat(n, info, digits);
  try {
    if (typeof fmt.formatToParts === 'function') {
      return fmt.formatToParts(n).map((p) => (p.type === 'currency' ? info.symbol : p.value)).join('');
    }
    return fmt.format(n);
  } catch {
    return fallbackFormat(n, info, digits);
  }
}

/**
 * The same text as formatMoney, split for display so the symbol and decimals
 * can be de-emphasised: { sign, symbol, symbolFirst, main, minor }.
 * `minor` includes the decimal mark (".50"); `main` keeps grouping ("1,23,456").
 * Joining the parts in order reproduces formatMoney's output (minus spacing).
 */
export function formatMoneyParts(value, options = {}) {
  const text = formatMoney(value, options);
  const info = getCurrencyInfo(options.code || currentCode);
  const sign = /^[-\u2212]/.test(text) ? '-' : '';
  let rest = sign ? text.slice(1) : text;
  let symbol = '';
  let symbolFirst = true;
  if (rest.startsWith(info.symbol)) {
    symbol = info.symbol;
    rest = rest.slice(info.symbol.length);
  } else if (rest.endsWith(info.symbol)) {
    symbol = info.symbol;
    symbolFirst = false;
    rest = rest.slice(0, -info.symbol.length);
  }
  rest = rest.replace(/^[\s\u00a0\u202f]+|[\s\u00a0\u202f]+$/g, '');
  // Minor part: a decimal mark followed by exactly 2 digits at the end, not grouping.
  const m = rest.match(/^(.*\d)([.,])(\d{2})$/);
  const isGrouping = m && m[2] === ',' && /^\d{1,3}(,\d{2,3})*$/.test(rest) && !hasFraction(value);
  if (m && !isGrouping) return { sign, symbol, symbolFirst, main: m[1], minor: `${m[2]}${m[3]}` };
  return { sign, symbol, symbolFirst, main: rest, minor: '' };
}

/**
 * Parse a user-typed or imported amount into a number (NaN if invalid).
 * Accepts either decimal mark so European keyboards work:
 *   "12.50", "12,50", "1,234.56", "1.234,56", "12,34,567" (Indian), "€ 45", "CHF 1’234.50", "-C$12".
 * A lone comma followed by exactly three digits ("1,234") is read as grouping,
 * matching existing INR behaviour. The value is not rounded or rescaled.
 */
export function parseAmount(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : NaN;
  let s = String(input ?? '')
    .replace(/CHF|INR|EUR|USD|GBP|CAD|AUD/gi, '')
    .replace(/[CA]?\$|[₹€£\s'’  ]/g, '');
  if (!s) return NaN;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    s = lastComma > lastDot
      ? s.replace(/\./g, '').replace(',', '.') // 1.234,56
      : s.replace(/,/g, '');                   // 1,234.56
  } else if (lastComma >= 0) {
    const commas = (s.match(/,/g) || []).length;
    if (commas === 1 && !/^[-+]?\d{1,3},\d{3}$/.test(s)) s = s.replace(',', '.'); // 12,5
    else s = s.replace(/,/g, '');                                                   // 1,234 / 12,34,567
  }
  if (!/^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return NaN;
  return Number(s);
}

// Drop-in replacements for the old module-level Intl.NumberFormat instances.
// They always read the current preference, so callers never cache a stale currency.
export const money = { format: (v) => formatMoney(v) };
export const moneyWhole = { format: (v) => formatMoney(v, { maximumFractionDigits: 0 }) };
export const moneyAuto = { format: (v) => formatMoney(v, { maximumFractionDigits: 'auto' }) };
export const moneyCompact = { format: (v) => formatMoney(v, { compact: true }) };

// ── Loading / migration ────────────────────────────────────────────────────────

// Keys that only exist once someone has used the app. Their presence means this
// is an existing installation, which has always displayed amounts in INR.
const EXISTING_INSTALL_KEYS = [
  'onboardingDone', 'transactions', 'monthlyBudget', 'savingsGoals',
  'categoryBudgets', 'bills_v2', 'savings_v1', 'dailySpendLimit',
];

const EURO_REGIONS = new Set([
  'AT', 'BE', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT',
  'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES', 'MC', 'SM', 'VA', 'AD', 'ME', 'XK',
]);
const REGION_CURRENCY = { IN: 'INR', US: 'USD', GB: 'GBP', CH: 'CHF', LI: 'CHF', CA: 'CAD', AU: 'AUD' };

// Suggest a currency for a fresh install from the device locale (no network).
export function guessCurrencyFromLocale(locale) {
  try {
    const tag = locale || Intl.NumberFormat().resolvedOptions().locale || '';
    const match = String(tag).replace(/_/g, '-').match(/-([A-Za-z]{2})(?:-|$)/);
    const region = match ? match[1].toUpperCase() : '';
    if (EURO_REGIONS.has(region)) return 'EUR';
    return REGION_CURRENCY[region] || DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

let loadPromise = null;

/**
 * Load the saved currency. Call once at startup before rendering amounts.
 *  - Saved, valid code → use it.
 *  - No code but wallet data exists (pre-currency install) → INR, saved so the
 *    choice never changes on its own. Records are not touched.
 *  - Fresh install → suggest from device locale; saved once onboarding confirms it.
 */
export function loadCurrency() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const stored = await AsyncStorage.getItem(CURRENCY_KEY);
        if (isSupportedCurrency(stored)) { applyCode(stored); return currentCode; }
        const existing = await AsyncStorage.multiGet(EXISTING_INSTALL_KEYS);
        if (existing.some(([, v]) => v != null)) {
          applyCode(DEFAULT_CURRENCY);
          await AsyncStorage.setItem(CURRENCY_KEY, DEFAULT_CURRENCY);
        } else {
          applyCode(guessCurrencyFromLocale());
        }
      } catch {
        // Storage unavailable: keep the INR default rather than block startup.
      }
      return currentCode;
    })();
  }
  return loadPromise;
}

export async function setCurrency(code) {
  if (!isSupportedCurrency(code)) throw new Error(`Unsupported currency: ${code}`);
  await AsyncStorage.setItem(CURRENCY_KEY, code);
  applyCode(code);
}

// Save the current (possibly suggested) currency if nothing is saved yet.
export async function ensureCurrencyPersisted() {
  try {
    const stored = await AsyncStorage.getItem(CURRENCY_KEY);
    if (!isSupportedCurrency(stored)) await AsyncStorage.setItem(CURRENCY_KEY, currentCode);
  } catch {}
}

// ── React bindings ─────────────────────────────────────────────────────────────

const CurrencyContext = createContext(null);

export function CurrencyProvider({ children }) {
  const [code, setCode] = useState(currentCode);

  useEffect(() => {
    listeners.add(setCode);
    setCode(currentCode);
    return () => { listeners.delete(setCode); };
  }, []);

  const changeCurrency = useCallback((next) => setCurrency(next), []);

  const value = useMemo(() => {
    const info = getCurrencyInfo(code);
    return {
      code,
      info,
      symbol: info.symbol,
      setCurrency: changeCurrency,
      format: (v, opts) => formatMoney(v, { ...opts, code }),
    };
  }, [code, changeCurrency]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

// Subscribing via this hook makes the component re-render when the currency changes.
export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (ctx) return ctx;
  const info = getCurrencyInfo(currentCode);
  return { code: currentCode, info, symbol: info.symbol, setCurrency, format: formatMoney };
}
