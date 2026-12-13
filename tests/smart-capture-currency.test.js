// Smart Expense Capture: international currencies and number formats.
// Every message below is a synthetic sample in the shape banks and payment apps
// use in India, the eurozone, the US and the UK. Names, accounts and reference
// numbers are placeholders.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { AsyncStorage, loadFresh, resetStore } = require('./setup');

const P = () => loadFresh('capture/parseTransaction.js');
const CUR = () => loadFresh('capture/currency.js');
const NOW = new Date(2026, 11, 13, 12, 0); // 13 Dec 2026, local time

const parse = (text, source = 'sms') => P().parseTransaction(text, { source, now: NOW });
const day = (iso) => { const d = new Date(iso); return [d.getFullYear(), d.getMonth() + 1, d.getDate()]; };
const optionList = (r) => r.fields.amount.optionDetails.map((o) => `${o.value} ${o.currency || (o.dollar ? '$' : '?')}`).sort();

// ── Number formats ────────────────────────────────────────────────────────────────
describe('number formats', () => {
  const cases = [
    // token, currency, value, ambiguous
    ['1,234.56', null, 1234.56, false], // US / UK / India
    ['1,23,456.78', 'INR', 123456.78, false], // Indian lakh grouping
    ['1,00,000', 'INR', 100000, false],
    ['1.234,56', 'EUR', 1234.56, false], // European
    ['1.234,56', null, 1234.56, false], // both marks present: only one reading
    ['1.234.567', 'GBP', 1234567, false], // several dots can only be grouping
    ['12,50', 'EUR', 12.5, false], // euro decimal comma
    ['1.234', 'EUR', 1234, false], // euro grouping
    ["1'234.50", 'CHF', 1234.5, false], // Swiss grouping
    ['1 234,56', 'EUR', 1234.56, false], // French grouping
    ['12.5', 'USD', 12.5, false],
    ['500', 'INR', 500, false],
    ['12,50', 'GBP', 12.5, true], // decimal comma is unusual for pounds: ask
    ['12,50', 'INR', 12.5, true],
    ['12,50', null, 12.5, true],
    ['1.234', 'USD', 1234, true], // 1234 or a mistyped 1.23? ask
    ['1.234', null, 1234, true],
    ['1 234', 'EUR', 1234, true], // one number or two: ask
  ];
  for (const [token, currency, value, ambiguous] of cases) {
    test(`${token} (${currency || 'no currency'}) → ${value}${ambiguous ? ', ask' : ''}`, () => {
      const r = CUR().parseAmountNumber(token, { currency });
      assert.equal(r.value, value);
      assert.equal(r.ambiguous, ambiguous);
    });
  }

  test('invalid groupings are rejected', () => {
    const { parseAmountNumber } = CUR();
    for (const t of ['1,2,3', '12,3456', '1.23.4', '1.234,5,6', "12'34", '0', '0,00', '99999999', '1,234.567']) {
      assert.equal(parseAmountNumber(t, { currency: 'EUR' }), null, t);
    }
  });

  test('a space-grouped number without decimals offers both readings', () => {
    assert.deepEqual(CUR().parseAmountNumber('1 234', { currency: 'EUR' }).readings, [1234, 1]);
  });
});

// ── Currency markers ──────────────────────────────────────────────────────────────
describe('currency markers', () => {
  test('symbols and codes name one currency; a bare $ does not', () => {
    const { currencyFromMarker } = CUR();
    const code = (m) => currencyFromMarker(m)?.code ?? null;
    assert.deepEqual(['₹', 'Rs.', 'rs', 'INR', '€', 'eur', '£', 'GBP', 'USD', 'US$', 'C$', 'CAD', 'A$', 'AUD', 'CHF'].map(code),
      ['INR', 'INR', 'INR', 'INR', 'EUR', 'EUR', 'GBP', 'GBP', 'USD', 'USD', 'CAD', 'CAD', 'AUD', 'AUD', 'CHF']);
    assert.deepEqual(currencyFromMarker('$'), { code: null, dollar: true });
  });

  test('codes inside other words are not currencies', () => {
    const codes = CUR().currencyCodesInText('EUROPE TRAVEL CARD, USDT wallet, GBPX ref 123456');
    assert.equal(codes.size, 0);
  });
});

// ── INR: existing behaviour is unchanged ──────────────────────────────────────────
describe('INR messages', () => {
  test('UPI debit: INR from "Rs", balance still ignored', () => {
    const r = parse('Rs.500.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici. UPI Ref No 612345678901. Avl Bal Rs.10,250.00');
    assert.equal(r.fields.amount.value, 500);
    assert.deepEqual(r.fields.currency, { value: 'INR', confidence: 'high', options: [] });
    assert.equal(r.fields.balance, 10250);
    assert.deepEqual(r.flags, ['balance_ignored']);
  });

  test('IMPS credit with lakh grouping is income in INR', () => {
    const r = parse('INR 1,00,000.00 credited to your A/c XX1234 on 12-12-26 by IMPS from EXAMPLE CO. IMPS Ref 612345678902');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 100000);
    assert.equal(r.fields.currency.value, 'INR');
  });

  test('amount without a symbol takes the message\'s only currency, as a "check"', () => {
    const r = parse('Dear UPI user A/C X1234 debited by 500.0 on date 12Dec26 trf to SWIGGY Refno 612345678901. Avl Bal Rs 2,000.00 -SBI');
    assert.equal(r.fields.amount.value, 500);
    assert.deepEqual(r.fields.currency, { value: 'INR', confidence: 'medium', options: [] });
  });

  test('no currency anywhere: left unstated and does not block (same as before)', () => {
    const r = parse('A/C X1234 debited by 500.0 on 12-12-26 trf to SWIGGY Refno 612345678901');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.currency.value, null);
    assert.equal(r.fields.currency.confidence, 'missing');
    assert.notEqual(r.status, 'needs_input');
  });

  test('a decimal comma in rupees is unusual: the amount is asked, not guessed', () => {
    const r = parse('Rs 250,50 debited from A/c XX1234 on 12-12-26 to VPA shop@okaxis');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.fields.amount.confidence, 'ambiguous');
    assert.deepEqual(r.fields.amount.options, [250.5]);
    assert.ok(r.flags.includes('amount_format_unclear'));
    assert.equal(r.status, 'needs_input');
  });

  test('"Rs.500,12/12/26": the date after a comma is not read as decimals', () => {
    const r = parse('Rs.500,12/12/26 debited from A/c XX1234 to VPA shop@okaxis');
    assert.notEqual(r.fields.amount.value, 500.12);
  });
});

// ── EUR ───────────────────────────────────────────────────────────────────────────
describe('EUR messages', () => {
  test('European format with a balance', () => {
    const r = parse('You spent EUR 1.234,56 at MEDIAMARKT on 12.12.2026 with card ending 1234. Available balance: EUR 3.456,78');
    assert.equal(r.fields.type.value, 'expense');
    assert.equal(r.fields.amount.value, 1234.56);
    assert.equal(r.fields.currency.value, 'EUR');
    assert.equal(r.fields.balance, 3456.78);
    assert.equal(r.fields.merchant.value, 'MEDIAMARKT');
    assert.deepEqual(day(r.fields.date.value), [2026, 12, 12]);
  });

  test('decimal comma with the € sign is read without asking', () => {
    const r = parse('You spent €12,50 at LIDL on 12/12/2026 with card ending 1234.');
    assert.equal(r.fields.amount.value, 12.5);
    assert.equal(r.fields.amount.confidence, 'high');
    assert.equal(r.fields.currency.value, 'EUR');
    assert.equal(r.status, 'ready');
  });

  test('symbol after the amount ("12,50 €")', () => {
    const r = parse('12,50 € paid to REWE on 12.12.2026 with card ending 1234');
    assert.equal(r.fields.amount.value, 12.5);
    assert.equal(r.fields.currency.value, 'EUR');
  });

  test('"€1.234" is one thousand two hundred and thirty-four euros', () => {
    const r = parse('You paid €1.234 to IKEA on 12.12.2026');
    assert.equal(r.fields.amount.value, 1234);
    assert.equal(r.fields.amount.confidence, 'high');
  });

  test('space grouping ("€ 1 234,56")', () => {
    const r = parse('€ 1 234,56 paid to MEDIAMARKT on 12.12.2026');
    assert.equal(r.fields.amount.value, 1234.56);
  });

  test('refund in euros is a refund, never an expense', () => {
    const r = parse('Refund of €49,99 from ZALANDO has been credited to your account on 12.12.2026.');
    assert.equal(r.kind, 'refund');
    assert.equal(r.fields.type.value, null);
    assert.equal(r.fields.amount.value, 49.99);
    assert.equal(r.fields.currency.value, 'EUR');
  });

  test('credit in euros is income', () => {
    const r = parse('You received EUR 250,00 from ALEX MORGAN on 12.12.2026. Ref 612345678903');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 250);
    assert.equal(r.fields.merchant.value, 'ALEX MORGAN');
  });
});

// ── USD and other dollars ─────────────────────────────────────────────────────────
describe('dollar messages', () => {
  test('a bare "$" is not assumed to be US dollars', () => {
    const r = parse('Your card ending 1234 was charged $45.99 at STARBUCKS on 12/12/2026.');
    assert.equal(r.fields.type.value, 'expense');
    assert.equal(r.fields.amount.value, 45.99);
    assert.equal(r.fields.currency.value, null);
    assert.equal(r.fields.currency.confidence, 'ambiguous');
    assert.deepEqual(r.fields.currency.options, ['USD', 'CAD', 'AUD']);
    assert.ok(r.flags.includes('currency_dollar_unclear'));
    assert.equal(r.status, 'needs_input');
  });

  test('"$" plus "USD" elsewhere in the message is US dollars', () => {
    const r = parse('Purchase of $12.00 at UBER on 12/12/2026. Amount in USD. Card ending 1234');
    assert.equal(r.fields.currency.value, 'USD');
    assert.equal(r.fields.currency.confidence, 'medium');
  });

  test('USD, US$, C$ and A$ are settled', () => {
    assert.equal(parse('You spent USD 20.00 at AMAZON on 12/12/2026').fields.currency.value, 'USD');
    assert.equal(parse('You spent US$ 20.00 at AMAZON on 12/12/2026').fields.currency.value, 'USD');
    assert.equal(parse('You spent C$20.00 at TIM HORTONS on 12/12/2026').fields.currency.value, 'CAD');
    assert.equal(parse('You spent A$20.00 at WOOLWORTHS on 12/12/2026').fields.currency.value, 'AUD');
  });

  test('USD with a date that reads both ways: date flagged for checking', () => {
    const r = parse('Your card ending 1234 was charged USD 45.99 at STARBUCKS on 12/05/2026.');
    assert.equal(r.fields.currency.value, 'USD');
    assert.equal(r.fields.date.confidence, 'low');
    assert.ok(r.flags.includes('date_order_unclear'));
  });

  test('USD date that can only be month/day is still read and flagged as before', () => {
    const r = parse('Your card ending 1234 was charged USD 45.99 at STARBUCKS on 12/25/2026.');
    assert.deepEqual(day(r.fields.date.value), [2026, 12, 25]);
    assert.ok(r.flags.includes('date_month_day_order'));
  });

  test('"$1.234" asks for both the number and the currency', () => {
    const r = parse('$1.234 paid to APPLE STORE on 12/12/2026');
    assert.equal(r.fields.amount.confidence, 'ambiguous');
    assert.deepEqual(r.fields.amount.options, [1234]);
    assert.equal(r.fields.currency.confidence, 'ambiguous');
  });

  test('a dollar refund is a refund', () => {
    const r = parse('Refund of USD 15.99 from AMAZON has been credited to your card ending 1234 on 12/12/2026.');
    assert.equal(r.kind, 'refund');
    assert.equal(r.fields.amount.value, 15.99);
    assert.equal(r.fields.currency.value, 'USD');
  });
});

// ── GBP ───────────────────────────────────────────────────────────────────────────
describe('GBP messages', () => {
  test('payment with balance: the balance is never the amount', () => {
    const r = parse('You paid £1,234.56 to BRITISH GAS on 12/12/2026. Available balance £2,000.00');
    assert.equal(r.fields.amount.value, 1234.56);
    assert.equal(r.fields.currency.value, 'GBP');
    assert.equal(r.fields.balance, 2000);
    assert.equal(r.fields.merchant.value, 'BRITISH GAS');
  });

  test('money received is income', () => {
    const r = parse('You received £50.00 from JOHN SMITH on 12/12/2026.');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 50);
    assert.equal(r.fields.merchant.value, 'JOHN SMITH');
  });

  test('"£12,50" is unusual for pounds: asked, not guessed', () => {
    const r = parse('£12,50 spent at TESCO on 12/12/2026');
    assert.equal(r.fields.amount.value, null);
    assert.deepEqual(r.fields.amount.options, [12.5]);
    assert.equal(r.fields.currency.value, 'GBP');
  });

  test('a balance-only message is not a transaction', () => {
    const r = parse('Your available balance on account ending 1234 is £1,234.56');
    assert.equal(r.status, 'not_transaction');
    assert.equal(r.notTransaction, 'balance_only');
    assert.equal(r.fields.amount.value, null);
  });

  test('a failed payment in pounds is not a transaction', () => {
    assert.equal(parse('Your payment of £30.00 to NETFLIX was declined. Card ending 1234').status, 'not_transaction');
  });
});

// ── Two currencies in one message ─────────────────────────────────────────────────
describe('multiple currencies', () => {
  test('foreign card purchase charged in rupees: the user chooses, each amount keeps its currency', () => {
    const r = parse('Your HDFC Bank Card XX1234 was used for USD 25.00 at AMAZON WEB SERVICES on 12-12-26. INR 2,150.40 debited incl. markup.');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.fields.amount.confidence, 'ambiguous');
    assert.deepEqual(optionList(r), ['2150.4 INR', '25 USD']);
    assert.equal(r.fields.currency.value, null);
    assert.deepEqual([...r.fields.currency.options].sort(), ['INR', 'USD']);
    assert.ok(r.flags.includes('multiple_currencies'));
    assert.equal(r.status, 'needs_input');
  });

  test('the same number in two currencies is two options, not one', () => {
    const r = parse('Card XX1234 used for EUR 25.00 at HOTEL EXAMPLE on 12-12-26. INR 25.00 debited as markup.');
    assert.deepEqual(optionList(r), ['25 EUR', '25 INR']);
    assert.equal(r.fields.currency.value, null);
    assert.equal(r.status, 'needs_input');
  });
});

// ── Screenshots ───────────────────────────────────────────────────────────────────
describe('payment screenshots in other currencies', () => {
  test('euro payment screen', () => {
    const r = parse('Payment successful\n€25,00\nPaid to\nREWE Markt\n12 Dec 2026, 10:30', 'screenshot');
    assert.equal(r.fields.amount.value, 25);
    assert.equal(r.fields.amount.confidence, 'medium'); // screenshots are always checked
    assert.deepEqual(r.fields.currency, { value: 'EUR', confidence: 'medium', options: [] });
    assert.equal(r.fields.merchant.value, 'REWE Markt');
  });

  test('pound money-received screen is income', () => {
    const r = parse('Money received\n£40.00\nFrom\nJANE DOE\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 40);
    assert.equal(r.fields.currency.value, 'GBP');
  });

  test('dollar screen asks which dollar', () => {
    const r = parse('Paid\n$12.00\nTo\nUBER\nDec 12, 2026 9:41 PM', 'screenshot');
    assert.equal(r.fields.amount.value, 12);
    assert.equal(r.fields.currency.confidence, 'ambiguous');
    assert.equal(r.status, 'needs_input');
  });

  test('OCR lines are grouped into rows and parsed with the euro format', () => {
    const PL = loadFresh('capture/pipeline.js');
    const text = PL.ocrResultToText({ lines: [
      { text: 'Paid to', top: 200, left: 40, bottom: 230 },
      { text: 'LIDL', top: 202, left: 500, bottom: 229 },
      { text: '1.234,56 €', top: 100, left: 300, bottom: 160 },
      { text: '12.12.2026 18:05', top: 260, left: 40, bottom: 285 },
    ] });
    const r = parse(text, 'screenshot');
    assert.equal(r.fields.amount.value, 1234.56);
    assert.equal(r.fields.currency.value, 'EUR');
  });

  test('the Indian screenshot with the ₹ misread as "F" is unchanged', () => {
    const r = parse('Paid to\nZomato\nF349\n12 Dec 2026, 8:45 pm', 'screenshot');
    assert.equal(r.fields.amount.value, 349);
    assert.ok(r.flags.includes('amount_without_currency'));
    assert.equal(r.fields.currency.confidence, 'missing');
  });
});

// ── Review, saving and backward compatibility ─────────────────────────────────────
describe('currency through review and saving', () => {
  const R = () => loadFresh('capture/record.js');
  const base = { type: 'expense', amount: '12.50', date: new Date(2026, 11, 12, 10, 30).toISOString(), category: 'Groceries', note: 'LIDL', merchant: 'LIDL', references: [], kind: 'debit' };

  test('the detected currency is saved with the transaction; the amount is not converted', () => {
    const tx = R().buildCapturedTransaction({ ...base, currency: 'EUR' }, { id: '1', source: 'sms' });
    assert.equal(tx.amount, -12.5);
    assert.equal(tx.currency, 'EUR');
  });

  test('without a currency the record is exactly the old shape', () => {
    const tx = R().buildCapturedTransaction(base, { id: '1', source: 'sms' });
    assert.equal('currency' in tx, false);
  });

  test('a different currency from the wallet needs explicit confirmation', () => {
    const { validateCaptureForm, FORM_WARNING } = R();
    assert.deepEqual(validateCaptureForm({ ...base, currency: 'EUR' }, { walletCurrency: 'INR' }).warnings, [FORM_WARNING.CURRENCY_MISMATCH]);
    assert.deepEqual(validateCaptureForm({ ...base, currency: 'EUR' }, { walletCurrency: 'EUR' }).warnings, []);
    assert.deepEqual(validateCaptureForm(base, { walletCurrency: 'INR' }).warnings, []);
  });

  test('an unclear currency must be chosen before saving', () => {
    const { validateCaptureForm, buildCapturedTransaction, FORM_ERROR } = R();
    const form = { ...base, currency: null, currencyRequired: true };
    assert.ok(validateCaptureForm(form).errors.includes(FORM_ERROR.CURRENCY));
    assert.throws(() => buildCapturedTransaction(form));
    assert.deepEqual(validateCaptureForm({ ...form, currency: 'USD' }).errors, []);
  });

  test('unknown currency codes are refused', () => {
    const { validateCaptureForm, FORM_ERROR } = R();
    assert.ok(validateCaptureForm({ ...base, currency: 'XYZ' }).errors.includes(FORM_ERROR.CURRENCY));
  });

  test('a saved record with a currency is read back by the existing wallet loader unchanged', async () => {
    const tx = R().buildCapturedTransaction({ ...base, currency: 'GBP' }, { id: '1', source: 'screenshot' });
    const old = { id: '0', category: 'Food', amount: -500, note: 'Lunch', type: 'expense', date: base.date, recurring: null };
    resetStore({ transactions: JSON.stringify([tx, old]) });
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { values, failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys, []);
    assert.deepEqual(values.transactions, [tx, old]);
  });
});

describe('duplicates across currencies', () => {
  const D = () => loadFresh('capture/duplicates.js');
  const date = new Date(2026, 11, 12, 10, 0).toISOString();
  const saved = (extra) => ({ id: 'a', type: 'expense', amount: -25, date, category: 'Food', note: '', ...extra });

  test('same amount and day in two different stated currencies is not a duplicate', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 25, date, currency: 'EUR' }, [saved({ currency: 'USD' })]);
    assert.deepEqual(m, []);
  });

  test('a manual entry (no currency) can still be a duplicate of a captured one', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 25, date, currency: 'EUR' }, [saved({})]);
    assert.equal(m.length, 1);
    assert.equal(m[0].level, 'likely');
  });

  test('same currency still matches', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 25, date, currency: 'EUR' }, [saved({ currency: 'EUR' })]);
    assert.equal(m.length, 1);
  });
});

describe('privacy', () => {
  test('currency module has no network, storage or native access', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const code = fs.readFileSync(path.join(__dirname, '..', 'capture', 'currency.js'), 'utf8');
    assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|AsyncStorage|require\(|import\s.*from/);
  });
});
