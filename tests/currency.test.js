const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { store, loadFresh, resetStore, LEGACY_WALLET } = require('./setup');

describe('formatMoney', () => {
  const { formatMoney: f } = loadFresh('CurrencyContext.js');

  test('every supported currency shows its symbol with correct grouping', () => {
    assert.equal(f(1234.5, { code: 'INR' }), '₹1,234.50');
    assert.equal(f(1234.5, { code: 'EUR' }), '€1,234.50');
    assert.equal(f(1234.5, { code: 'USD' }), '$1,234.50');
    assert.equal(f(1234.5, { code: 'GBP' }), '£1,234.50');
    assert.equal(f(1234.5, { code: 'CAD' }), 'C$1,234.50');
    assert.equal(f(1234.5, { code: 'AUD' }), 'A$1,234.50');
    const chf = f(1234.5, { code: 'CHF' });
    assert.match(chf, /^CHF\s?1['’]234\.50$/);
  });

  test('INR keeps lakh/crore grouping (no regression)', () => {
    assert.equal(f(1234567.891, { code: 'INR' }), '₹12,34,567.89');
    assert.equal(f(1500, { code: 'INR', maximumFractionDigits: 0 }), '₹1,500');
    assert.equal(f(25000000, { code: 'INR', compact: true }), '₹2.5Cr');
    assert.equal(f(1250000, { code: 'INR', compact: true }), '₹12.5L');
  });

  test('negative values', () => {
    assert.equal(f(-1234.5, { code: 'EUR' }), '-€1,234.50');
    assert.equal(f(-99, { code: 'USD', maximumFractionDigits: 0 }), '-$99');
    assert.equal(f(-1500000, { code: 'CAD', compact: true }), '-C$1.5M');
    const chf = f(-50, { code: 'CHF' });
    assert.ok(chf.includes('-') && chf.includes('CHF') && chf.includes('50.00'), chf);
  });

  test('no negative zero after rounding', () => {
    assert.equal(f(-0, { code: 'EUR' }), '€0.00');
    assert.equal(f(-0.001, { code: 'EUR' }), '€0.00');
    assert.equal(f(-0.4, { code: 'USD', maximumFractionDigits: 0 }), '$0');
  });

  test('rounding and precision', () => {
    assert.equal(f(0.1 + 0.2, { code: 'EUR' }), '€0.30');
    assert.equal(f(1.005, { code: 'USD' }).startsWith('$1.0'), true);
    assert.equal(f(9.99, { code: 'EUR', maximumFractionDigits: 'auto' }), '€9.99');
    assert.equal(f(1500, { code: 'EUR', maximumFractionDigits: 'auto' }), '€1,500');
    assert.equal(f(10.5, { code: 'GBP', maximumFractionDigits: 'auto' }), '£10.50');
  });

  test('large amounts', () => {
    assert.equal(f(1e12, { code: 'USD' }), '$1,000,000,000,000.00');
    assert.equal(f(1500000, { code: 'EUR', compact: true }), '€1.5M');
    assert.equal(f(45000, { code: 'AUD', compact: true }), 'A$45K');
    assert.equal(f(999, { code: 'GBP', compact: true }), '£999');
  });

  test('invalid input renders as zero, never NaN/Infinity', () => {
    for (const v of [NaN, undefined, null, 'abc', Infinity, -Infinity]) {
      assert.doesNotMatch(f(v, { code: 'USD' }), /NaN|Infinity|∞/, String(v));
    }
  });

  test('formatting never mutates the source record', () => {
    const tx = Object.freeze({ amount: -1234.56 });
    f(tx.amount, { code: 'EUR' });
    f(tx.amount, { code: 'INR', compact: true });
    assert.equal(tx.amount, -1234.56);
  });

  test('pure-JS fallback when Intl is unavailable', () => {
    const Orig = Intl.NumberFormat;
    Intl.NumberFormat = function broken() { throw new Error('no Intl'); };
    try {
      const C = loadFresh('CurrencyContext.js');
      assert.equal(C.formatMoney(-1234.5, { code: 'EUR' }), '-€1,234.50');
      assert.equal(C.formatMoney(1234, { code: 'CHF', maximumFractionDigits: 0 }), 'CHF 1,234');
    } finally {
      Intl.NumberFormat = Orig;
    }
  });
});

describe('parseAmount', () => {
  const { parseAmount: p } = loadFresh('CurrencyContext.js');

  test('plain and dot-decimal input', () => {
    assert.equal(p('12.50'), 12.5);
    assert.equal(p('1200'), 1200);
    assert.equal(p('.5'), 0.5);
    assert.equal(p('-500'), -500);
  });

  test('European comma decimal', () => {
    assert.equal(p('12,50'), 12.5);
    assert.equal(p('12,5'), 12.5);
    assert.equal(p('1.234,56'), 1234.56);
    assert.equal(p('€ 45,90'), 45.9);
  });

  test('grouping separators (US, Indian, Swiss)', () => {
    assert.equal(p('1,234.56'), 1234.56);
    assert.equal(p('1,234'), 1234);
    assert.equal(p('12,34,567'), 1234567);
    assert.equal(p('1,00,000'), 100000);
    assert.equal(p('CHF 1’234.50'), 1234.5);
    assert.equal(p("1'234.50"), 1234.5);
  });

  test('currency symbols and codes', () => {
    assert.equal(p('₹1,200'), 1200);
    assert.equal(p('C$12'), 12);
    assert.equal(p('-C$12'), -12);
    assert.equal(p('A$-3.5'), -3.5);
    assert.equal(p('-£99'), -99);
    assert.equal(p('USD 20'), 20);
  });

  test('invalid input is NaN (never silently truncated)', () => {
    for (const v of ['', '   ', 'abc', '12abc', '1.2.3', '--5', null, undefined]) {
      assert.ok(Number.isNaN(p(v)), String(v));
    }
  });

  test('no rounding or rescaling', () => {
    assert.equal(p('12.345'), 12.345);
    assert.equal(p('1000000000'), 1e9);
  });
});

describe('currency setting persistence & migration', () => {
  beforeEach(() => resetStore());

  test('existing install without currency key defaults to INR and touches nothing else', async () => {
    resetStore(LEGACY_WALLET);
    const before = new Map(store);
    const C = loadFresh('CurrencyContext.js');
    assert.equal(await C.loadCurrency(), 'INR');
    assert.equal(store.get('currencyCode'), 'INR');
    for (const [k, v] of before) assert.equal(store.get(k), v, `${k} changed`);
    assert.equal(store.size, before.size + 1);
  });

  test('switching currency many times never changes any record', async () => {
    resetStore(LEGACY_WALLET);
    const C = loadFresh('CurrencyContext.js');
    await C.loadCurrency();
    const before = new Map(store);
    for (const code of ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'INR', 'EUR']) await C.setCurrency(code);
    for (const [k, v] of before) if (k !== 'currencyCode') assert.equal(store.get(k), v, `${k} changed`);
    assert.equal(store.get('currencyCode'), 'EUR');
    assert.equal(C.money.format(-500), '-€500.00');
  });

  test('selection survives an app restart', async () => {
    resetStore({ ...LEGACY_WALLET, currencyCode: 'CHF' });
    const C = loadFresh('CurrencyContext.js');
    assert.equal(await C.loadCurrency(), 'CHF');
    assert.equal(C.getCurrencySymbol(), 'CHF');
  });

  test('fresh install suggests from device region and persists only once confirmed', async () => {
    const Orig = Intl.NumberFormat;
    Intl.NumberFormat = function fake(l, o) {
      if (l === undefined) return { resolvedOptions: () => ({ locale: 'de-DE' }) };
      return new Orig(l, o);
    };
    try {
      const C = loadFresh('CurrencyContext.js');
      assert.equal(await C.loadCurrency(), 'EUR');
      assert.equal(store.get('currencyCode'), undefined);
      await C.ensureCurrencyPersisted();
      assert.equal(store.get('currencyCode'), 'EUR');
    } finally {
      Intl.NumberFormat = Orig;
    }
  });

  test('locale guesses', () => {
    const { guessCurrencyFromLocale: g } = loadFresh('CurrencyContext.js');
    assert.equal(g('de-DE'), 'EUR');
    assert.equal(g('fr_FR'), 'EUR');
    assert.equal(g('en-IN'), 'INR');
    assert.equal(g('en-GB'), 'GBP');
    assert.equal(g('de-CH'), 'CHF');
    assert.equal(g('en-CA'), 'CAD');
    assert.equal(g('en-AU'), 'AUD');
    assert.equal(g('en-US'), 'USD');
    assert.equal(g('ja-JP'), 'INR');
    assert.equal(g('en'), 'INR');
  });

  test('corrupt stored currency falls back; unsupported codes are rejected', async () => {
    resetStore({ currencyCode: 'XYZ', transactions: '[]' });
    const C = loadFresh('CurrencyContext.js');
    assert.equal(await C.loadCurrency(), 'INR');
    await assert.rejects(() => C.setCurrency('XYZ'));
    assert.equal(store.get('transactions'), '[]');
  });
});

describe('formatMoneyParts (display split for de-emphasised symbol and decimals)', () => {
  const join = (p) => `${p.sign}${p.symbolFirst ? p.symbol : ''}${p.main}${p.minor}${p.symbolFirst ? '' : p.symbol}`;

  test('splits symbol, whole part and decimals without changing the text', () => {
    const c = loadFresh('CurrencyContext.js');
    const p = c.formatMoneyParts(123456.5, { code: 'INR' });
    assert.deepEqual(p, { sign: '', symbol: '₹', symbolFirst: true, main: '1,23,456', minor: '.50' });
    for (const [v, o] of [[123456.5, {}], [-1200, { maximumFractionDigits: 'auto' }], [0.5, {}], [1234, { maximumFractionDigits: 0 }], [152000, { compact: true }]]) {
      assert.equal(join(c.formatMoneyParts(v, { code: 'INR', ...o })), c.formatMoney(v, { code: 'INR', ...o }).replace(/[\s  ]/g, ''));
    }
  });

  test('keeps the sign and leaves Indian grouping in the whole part', () => {
    const c = loadFresh('CurrencyContext.js');
    const p = c.formatMoneyParts(-1234567, { code: 'INR', maximumFractionDigits: 0 });
    assert.equal(p.sign, '-');
    assert.equal(p.main, '12,34,567');
    assert.equal(p.minor, '');
  });
});
