// Smart Expense Capture: parser, duplicates, categories, pipeline and record tests.
// Every message below is a synthetic sample in the shape Indian banks and UPI
// apps use. Names, accounts and reference numbers are placeholders.
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { AsyncStorage, store, loadFresh, resetStore } = require('./setup');

const P = () => loadFresh('capture/parseTransaction.js');
const NOW = new Date(2026, 11, 13, 12, 0); // 13 Dec 2026, local time

const parse = (text, source = 'sms') => P().parseTransaction(text, { source, now: NOW });
const localParts = (iso) => {
  const d = new Date(iso);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
};

// ── Common UPI / bank debit formats ───────────────────────────────────────────────
describe('bank and UPI debit messages', () => {
  const cases = [
    {
      name: 'HDFC UPI "Sent"',
      text: 'Sent Rs.500.00\nFrom HDFC Bank A/C *1234\nTo SWIGGY\nOn 12/12/26\nRef 612345678901\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808',
      amount: 500, merchant: 'SWIGGY', day: [2026, 12, 12], ref: '612345678901',
    },
    {
      name: 'SBI UPI debit without currency symbol',
      text: 'Dear UPI user A/C X1234 debited by 500.0 on date 12Dec26 trf to SWIGGY Refno 612345678901. If not u? call 1800111109. -SBI',
      amount: 500, merchant: 'SWIGGY', day: [2026, 12, 12], ref: '612345678901',
    },
    {
      name: 'ICICI debit naming the payee as "credited"',
      text: 'ICICI Bank Acct XX123 debited for Rs 500.00 on 12-Dec-26; SWIGGY credited. UPI:612345678901. Call 18002662 for dispute. SMS BLOCK 123 to 9215676766.',
      amount: 500, merchant: 'SWIGGY', day: [2026, 12, 12], ref: '612345678901',
    },
    {
      name: 'Axis UPI/P2M debit',
      text: 'INR 500.00 debited\nA/c no. XX1234\n12-12-26, 10:15:30\nUPI/P2M/612345678901/SWIGGY LIMITED\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank',
      amount: 500, merchant: 'SWIGGY LIMITED', day: [2026, 12, 12], ref: '612345678901', time: [10, 15],
    },
    {
      name: 'HDFC credit-card spend with available limit',
      text: 'Rs.1,299.00 spent on HDFC Bank Card x1234 at AMAZON PAY INDIA on 2026-12-12:18:22:10 Avl Lmt: Rs 45,000.00. Not you? Call 18002586161',
      amount: 1299, merchant: 'AMAZON PAY INDIA', day: [2026, 12, 12], time: [18, 22], balance: 45000, method: 'Card',
    },
    {
      name: 'SBI card "Thank you for using"',
      text: 'Thank you for using your SBI Credit Card ending 1234 for Rs. 750.00 at ZOMATO on 12/12/26. Avl Lmt Rs.1,20,000.',
      amount: 750, merchant: 'ZOMATO', day: [2026, 12, 12], balance: 120000, method: 'Credit card',
    },
  ];

  for (const c of cases) {
    test(c.name, () => {
      const r = parse(c.text);
      assert.equal(r.kind, 'debit');
      assert.equal(r.fields.type.value, 'expense');
      assert.equal(r.fields.amount.value, c.amount);
      assert.equal(r.fields.merchant.value, c.merchant);
      assert.deepEqual(localParts(r.fields.date.value).slice(0, 3), c.day);
      if (c.time) assert.deepEqual(localParts(r.fields.date.value).slice(3), c.time);
      if (c.ref) assert.equal(r.fields.references[0], c.ref);
      if (c.balance) assert.equal(r.fields.balance, c.balance);
      if (c.method) assert.equal(r.fields.paymentMethod, c.method);
      assert.notEqual(r.status, 'not_transaction');
      assert.notEqual(r.status, 'needs_input');
    });
  }
});

describe('bank and UPI credit messages', () => {
  test('ICICI credit is income, never an expense', () => {
    const r = parse('Dear Customer, Acct XX123 is credited with Rs 2,500.00 on 12-Dec-26 from RAHUL SHARMA. UPI:612345678903-ICICI Bank.');
    assert.equal(r.kind, 'credit');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 2500);
    assert.equal(r.fields.merchant.value, 'RAHUL SHARMA');
  });

  test('Kotak "Received" with VPA sender', () => {
    const r = parse('Received Rs.800.00 in your Kotak Bank AC X1234 from rahul.sharma@okaxis on 12-12-26.UPI Ref:612345678904.');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 800);
    assert.equal(r.fields.merchant.value, 'rahul.sharma@okaxis');
    assert.deepEqual(r.fields.references, ['612345678904']);
  });

  test('HDFC credit "from VPA … (UPI …)"', () => {
    const r = parse('Rs.800.00 credited to HDFC Bank A/c XX1234 on 12-12-26 from VPA rahul.sharma@okaxis (UPI 612345678905)');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.merchant.value, 'rahul.sharma@okaxis');
    assert.equal(r.fields.references[0], '612345678905');
  });

  test('"X paid you" notification is income', () => {
    const r = parse('RAHUL SHARMA paid you Rs 450.00 on 12 Dec 2026. UPI Ref 612345678911');
    assert.equal(r.kind, 'credit');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 450);
    assert.equal(r.fields.merchant.value, 'RAHUL SHARMA');
  });

  test('NEFT credit with Indian digit grouping', () => {
    const r = parse('INR 1,00,000.00 credited to A/c XX1234 on 12-12-26 by NEFT from ACME PVT LTD. Avl Bal INR 1,25,000.00');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 100000);
    assert.equal(r.fields.balance, 125000);
  });

  test('a debit and a credit to the user\'s own account: direction is asked, not guessed', () => {
    const r = parse('Rs 500 debited from A/c XX1234 on 12-12-26. Rs 500 credited to A/c XX1234 on 12-12-26.');
    assert.equal(r.fields.type.value, null);
    assert.equal(r.fields.type.confidence, 'ambiguous');
    assert.equal(r.status, 'needs_input');
  });
});

// ── Refunds and reversals ────────────────────────────────────────────────────────
describe('refunds and reversals', () => {
  const refunds = {
    'merchant refund': 'Refund of Rs 349.00 for your order from MYNTRA has been credited to your A/c XX1234 on 11-12-26. Avl Bal Rs 10,349.00',
    'failed-UPI refund': 'Rs 500 refund for failed UPI txn Ref 612345678909 credited to A/c XX1234 on 12-12-26',
    reversal: 'Dear Customer, your txn of Rs 200.00 dated 10-12-26 has been reversed to your A/c XX1234.',
    'debit reversed after failure': 'Rs 500 debited from your A/c XX1234 for failed UPI txn on 10-12-26 has been reversed on 12-12-26.',
  };
  for (const [name, text] of Object.entries(refunds)) {
    test(`${name} is a refund and is never typed as an expense`, () => {
      const r = parse(text);
      assert.equal(r.kind, 'refund');
      assert.notEqual(r.fields.type.value, 'expense');
      assert.ok(r.flags.includes('refund'));
      assert.notEqual(r.status, 'ready');
    });
  }

  test('refund amount is the refund, not the balance after it', () => {
    const r = parse(refunds['merchant refund']);
    assert.equal(r.fields.amount.value, 349);
    assert.equal(r.fields.balance, 10349);
    assert.equal(r.fields.merchant.value, 'MYNTRA');
  });

  test('a refund that is only initiated is not a transaction yet', () => {
    const r = parse('Refund of Rs 349 for your MYNTRA order has been initiated and will be credited in 5-7 working days.');
    assert.equal(r.status, 'not_transaction');
    assert.equal(r.notTransaction, 'refund_pending');
  });
});

// ── Balance vs transaction amount ─────────────────────────────────────────────────
describe('available balance is never the transaction amount', () => {
  test('balance before the amount', () => {
    const r = parse('Avl Bal for A/c XX1234 on 12-Dec: Rs 25,000.00. Rs 500 debited for SWIGGY on 12-Dec-26.');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.balance, 25000);
  });

  test('balance after the amount ("… is your available balance")', () => {
    const r = parse('Rs 300 spent at CAFE COFFEE on 12/12/26. Rs 4,700 is your available balance.');
    assert.equal(r.fields.amount.value, 300);
    assert.equal(r.fields.balance, 4700);
  });

  test('balance equal to the amount is still recognised as both', () => {
    const r = parse('Rs 500 debited from A/c XX1234 on 12-12-26 to swiggy@icici. Avl Bal Rs 500');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.balance, 500);
  });

  test('a balance-only message gives no amount and is not a transaction', () => {
    const r = parse('Your A/c XX1234 balance is Rs 25,000.00 as on 12-12-26.');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.status, 'not_transaction');
    assert.equal(r.notTransaction, 'balance_only');
  });

  test('no amount but a balance: amount stays missing', () => {
    const r = parse('Your A/c XX1234 has been debited on 12-12-26. Avl Bal Rs 9,360.00');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.fields.amount.confidence, 'missing');
    assert.equal(r.status, 'needs_input');
  });

  test('reference numbers, phone numbers and card digits are never amounts', () => {
    const r = parse('Rs 250 debited from A/c XX1234 to swiggy@icici on 12-12-26. UPI Ref 612345678901. Call 18002586161');
    assert.equal(r.fields.amount.value, 250);
    assert.deepEqual(r.fields.amount.options, []);
  });
});

// ── Ambiguous / incorrect amounts ─────────────────────────────────────────────────
describe('ambiguous and incorrect amounts', () => {
  test('two different transaction amounts → user chooses', () => {
    const r = parse('Rs 500 debited and Rs 50 debited as fee from A/c XX1234 on 12-12-26');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.fields.amount.confidence, 'ambiguous');
    assert.deepEqual(r.fields.amount.options.sort((a, b) => a - b), [50, 500]);
    assert.equal(r.status, 'needs_input');
  });

  test('due amounts on a statement are not transactions', () => {
    const r = parse('Your HDFC Credit Card statement: Total Amt Due Rs 12,345.00, Min Amt Due Rs 620.00. Due date 20-12-26.');
    assert.equal(r.status, 'not_transaction');
    assert.equal(r.fields.amount.value, null);
  });

  test('malformed numbers are rejected', () => {
    const { parseAmountToken } = P();
    assert.equal(parseAmountToken('1,2,3'), null);
    assert.equal(parseAmountToken('12,34'), null);
    assert.equal(parseAmountToken('0'), null);
    assert.equal(parseAmountToken('999999999'), null);
    assert.equal(parseAmountToken('1,00,000.50'), 100000.5);
    assert.equal(parseAmountToken('1,234,567'), 1234567);
  });
});

// ── Not transactions ──────────────────────────────────────────────────────────────
describe('messages that are not completed transactions', () => {
  const cases = {
    otp: '123456 is the OTP for your transaction of Rs 5,000.00 at AMAZON. Do not share it with anyone.',
    failed: 'Your UPI payment of Rs 500 to SWIGGY failed. Any amount debited will be refunded. Ref 612345678901',
    request: 'RAHUL SHARMA has requested money from you on Google Pay. Amount Rs 300. Approve only if you know them.',
    upcoming: 'Rs 199 will be debited from your A/c XX1234 on 15-12-26 towards NETFLIX mandate.',
    reminder: 'Your HDFC Credit Card statement: Total Amt Due Rs 12,345.00, Min Amt Due Rs 620.00. Due date 20-12-26.',
  };
  for (const [reason, text] of Object.entries(cases)) {
    test(`${reason} → not_transaction`, () => {
      const r = parse(text);
      assert.equal(r.status, 'not_transaction');
      assert.equal(r.notTransaction, reason);
      assert.equal(r.fields.type.value, null);
    });
  }

  test('credit-card bill payment is a transfer, type left to the user', () => {
    const r = parse('Payment of Rs 12,345.00 received towards your HDFC Bank Credit Card XX1234 on 12-12-26. Thank you.');
    assert.equal(r.kind, 'transfer');
    assert.equal(r.fields.type.value, null);
    assert.ok(r.flags.includes('card_payment'));
  });

  test('empty and number-free text is empty', () => {
    assert.equal(parse('').status, 'empty');
    assert.equal(parse('hello there').status, 'empty');
    assert.equal(parse(null).status, 'empty');
  });
});

// ── Dates ─────────────────────────────────────────────────────────────────────────
describe('dates', () => {
  test('missing date is never filled in', () => {
    const r = parse('Rs 250 debited from A/c XX1234 to swiggy@icici. UPI Ref 612345678901.');
    assert.equal(r.fields.date.value, null);
    assert.equal(r.fields.date.confidence, 'missing');
    assert.equal(r.status, 'needs_input');
  });

  test('missing merchant does not block, but is not "ready"', () => {
    const r = parse('Your A/c XX1234 is debited with INR 640.00 on 12-12-26. Avl Bal INR 9,360.00');
    assert.equal(r.fields.merchant.value, null);
    assert.equal(r.fields.amount.value, 640);
    assert.equal(r.status, 'review');
  });

  test('formats: dd/mm/yy, dd-Mon-yy, ddMonyy, d Month yyyy, Mon d, yyyy, ISO', () => {
    const { extractDate } = P();
    const expect = [2026, 12, 9];
    for (const s of ['on 09/12/26', 'on 09-Dec-26', 'on 09Dec26', 'on 9 December 2026', 'on Dec 9, 2026', 'on 2026-12-09', 'on 09.12.2026']) {
      const d = extractDate(s, { now: NOW });
      assert.deepEqual(localParts(d.value).slice(0, 3), expect, s);
    }
  });

  test('day/month order: Indian convention, month/day only when forced and flagged', () => {
    const { extractDate } = P();
    assert.deepEqual(localParts(extractDate('on 05/06/26', { now: NOW }).value).slice(0, 3), [2026, 6, 5]);
    const us = extractDate('on 12/25/26', { now: NOW });
    assert.deepEqual(localParts(us.value).slice(0, 3), [2026, 12, 25]);
    assert.ok(us.notes.includes('month_day_order'));
  });

  test('impossible dates are rejected', () => {
    const { extractDate } = P();
    assert.equal(extractDate('on 31/02/26', { now: NOW }).value, null);
    assert.equal(extractDate('on 45-13-26', { now: NOW }).value, null);
  });

  test('future dates are low confidence', () => {
    const r = parse('Rs 300 debited on 25-12-26 at STORE ONE');
    assert.equal(r.fields.date.confidence, 'low');
    assert.ok(r.flags.includes('date_future'));
  });

  test('day and month without a year: most recent past date, medium confidence', () => {
    const { extractDate } = P();
    const d = extractDate('12 Dec, 08:45 PM', { now: NOW });
    assert.deepEqual(localParts(d.value), [2026, 12, 12, 20, 45]);
    assert.equal(d.confidence, 'medium');
    const jan = extractDate('20 Dec', { now: new Date(2027, 0, 5) });
    assert.deepEqual(localParts(jan.value).slice(0, 3), [2026, 12, 20]);
  });

  test('a time is not mistaken for a year', () => {
    const { extractDate } = P();
    const d = extractDate('on 12 Dec 10:30 am', { now: NOW });
    assert.deepEqual(localParts(d.value), [2026, 12, 12, 10, 30]);
  });
});

// ── Screenshots (OCR text) ────────────────────────────────────────────────────────
describe('payment screenshots (OCR text)', () => {
  test('Google Pay receipt', () => {
    const r = parse('₹500\nPaid to Swiggy\nswiggy@icici\nCompleted\n12 Dec 2026, 10:30 am\nUPI transaction ID\n612345678901\nTo: SWIGGY\nFrom: RAHUL SHARMA (HDFC Bank)\nXXXXXX1234\nGoogle transaction ID\nCICAgOCx1234abcd', 'screenshot');
    assert.equal(r.fields.type.value, 'expense');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.merchant.value, 'Swiggy');
    assert.deepEqual(localParts(r.fields.date.value), [2026, 12, 12, 10, 30]);
    assert.equal(r.fields.references[0], '612345678901');
  });

  test('PhonePe paid screen with the amount shown twice', () => {
    const r = parse('Transaction Successful\n12:30 pm on 12 Dec 2026\nPaid to\nSwiggy\nswiggy@icici\n₹500\nDebited from\nXXXXXXXX1234\n₹500\nUTR: 612345678901\nTransaction ID\nT2612121230123456789', 'screenshot');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.merchant.value, 'Swiggy');
    assert.deepEqual(localParts(r.fields.date.value), [2026, 12, 12, 12, 30]);
    assert.deepEqual(r.fields.references, ['612345678901', 'T2612121230123456789']);
  });

  test('PhonePe received screen is income', () => {
    const r = parse('Transaction Successful\n09:10 am on 11 Dec 2026\nReceived from\nRAHUL SHARMA\n₹1,200\nCredited to\nXXXX1234\nUTR: 612345678912', 'screenshot');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.amount.value, 1200);
    assert.equal(r.fields.merchant.value, 'RAHUL SHARMA');
  });

  test('Paytm screen', () => {
    const r = parse('Paid Successfully to\nZomato\n₹ 349\nUPI Ref No: 612345678913\n12 Dec, 08:45 PM', 'screenshot');
    assert.equal(r.fields.amount.value, 349);
    assert.equal(r.fields.merchant.value, 'Zomato');
  });

  test('screenshot fields are never "high": OCR text must be checked', () => {
    const r = parse('₹500\nPaid to Swiggy\n12 Dec 2026, 10:30 am\nUPI transaction ID 612345678901', 'screenshot');
    assert.notEqual(r.fields.amount.confidence, 'high');
    assert.notEqual(r.fields.type.confidence, 'high');
    assert.notEqual(r.fields.merchant.confidence, 'high');
    assert.notEqual(r.status, 'ready');
  });

  test('amount read without a ₹ sign is low confidence and flagged', () => {
    const r = parse('Paid to\nSwiggy\n2500\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.amount.value, 2500);
    assert.equal(r.fields.amount.confidence, 'low');
    assert.ok(r.flags.includes('amount_without_currency'));
  });

  test('₹ misread by on-device OCR as a letter ("F349") is a low-confidence amount', () => {
    // Real ML Kit output for a "₹349" receipt on an Android 15 emulator.
    const r = parse('F349\nPaid to Zomato\nZomato@hdfcbank\nCompleted\n12 Dec 2026, 8:45 pm\nUPI transaction ID\n612345678913\nFrom: RAHUL SHARMA (HDFC Bank)', 'screenshot');
    assert.equal(r.fields.amount.value, 349);
    assert.equal(r.fields.amount.confidence, 'low');
    assert.ok(r.flags.includes('amount_without_currency'));
    assert.equal(r.fields.merchant.value, 'Zomato');
    assert.equal(r.fields.type.value, 'expense');
    assert.equal(r.fields.references[0], '612345678913');
    // The same letter inside other text is never an amount.
    assert.equal(parse('Paid to\nFlat 12B\n12 Dec 2026', 'screenshot').fields.amount.value, null);
  });

  test('a year on its own line is not an amount', () => {
    const r = parse('Paid to\nSwiggy\n2026\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.amount.value, null);
  });

  test('failed payment screenshot is not a transaction', () => {
    const r = parse('Payment Failed\n₹500\nTo Swiggy\n12 Dec 2026\nMoney will be refunded if debited', 'screenshot');
    assert.equal(r.status, 'not_transaction');
    assert.equal(r.notTransaction, 'failed');
  });

  test('pending payment is low confidence', () => {
    const r = parse('Payment pending\n₹500\nPaid to Swiggy\n12 Dec 2026', 'screenshot');
    assert.ok(r.flags.includes('pending'));
    assert.notEqual(r.status, 'ready');
  });
});

// ── Duplicates ────────────────────────────────────────────────────────────────────
describe('duplicate detection', () => {
  const D = () => loadFresh('capture/duplicates.js');
  const day = (d, h = 10) => new Date(2026, 11, d, h).toISOString();
  const saved = [
    { id: 'a', type: 'expense', amount: -500, category: 'Food', note: 'Swiggy', merchant: 'SWIGGY', date: day(12), captureRefs: ['612345678901'] },
    { id: 'b', type: 'expense', amount: -250, category: 'Food', note: 'Lunch', date: day(12, 13) },
    { id: 'c', type: 'income', amount: 500, category: 'Gift', note: '', date: day(12) },
    { id: 'd', type: 'expense', amount: -120, category: 'Travel', note: '', merchant: 'UBER', date: day(11) },
  ];

  test('same reference → exact duplicate', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 500, date: day(12), merchant: 'Swiggy', references: ['612345678901'] }, saved);
    assert.equal(m[0].level, 'exact');
    assert.equal(m[0].transaction.id, 'a');
  });

  test('different known references → never a duplicate, even with the same amount and day', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 500, date: day(12), merchant: 'Swiggy', references: ['612345678999'] }, saved);
    assert.deepEqual(m, []);
  });

  test('manual entry with the same amount on the same day → likely (its note says nothing about the merchant)', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 250, date: day(12, 20), merchant: 'ZOMATO', references: [] }, saved);
    assert.equal(m.length, 1);
    assert.equal(m[0].level, 'likely');
    assert.equal(m[0].transaction.id, 'b');
  });

  test('same amount, adjacent day → possible', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 120, date: day(12), merchant: 'Uber', references: [] }, saved);
    assert.equal(m[0].level, 'possible');
  });

  test('a different captured merchant is not a duplicate (legitimate repeat amounts)', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 120, date: day(11), merchant: 'RAPIDO', references: [] }, saved);
    assert.deepEqual(m, []);
  });

  test('type must match: an income of the same amount is not an expense duplicate', () => {
    const m = D().findPossibleDuplicates({ type: 'income', amount: 250, date: day(12), references: [] }, saved);
    assert.deepEqual(m, []);
  });

  test('far-apart dates are not duplicates', () => {
    const m = D().findPossibleDuplicates({ type: 'expense', amount: 250, date: day(5), references: [] }, saved);
    assert.deepEqual(m, []);
  });

  test('VPA and company suffixes still match the same merchant', () => {
    const { merchantsMatch } = D();
    assert.ok(merchantsMatch('swiggy@icici', 'SWIGGY LIMITED'));
    assert.ok(merchantsMatch('Zomato', 'ZOMATO PVT LTD'));
    assert.ok(!merchantsMatch('Zomato', 'Swiggy'));
  });

  test('it only reads: the saved list is not modified', () => {
    const copy = JSON.parse(JSON.stringify(saved));
    D().findPossibleDuplicates({ type: 'expense', amount: 500, date: day(12), references: ['612345678901'] }, saved);
    assert.deepEqual(saved, copy);
  });
});

// ── Categories and learning ───────────────────────────────────────────────────────
describe('category suggestions and learning', () => {
  beforeEach(() => resetStore());
  const C = () => loadFresh('capture/categorySuggest.js');
  const EXPENSE = ['Food', 'Travel', 'Shopping', 'Bills', 'Rent', 'Health', 'Entertainment', 'Groceries', 'Education', 'Fuel', 'Savings', 'Other'];

  test('keyword suggestion only points at existing categories', () => {
    const { suggestCategory } = C();
    assert.deepEqual(suggestCategory({ merchant: 'SWIGGY', type: 'expense', categories: EXPENSE }), { category: 'Food', source: 'keyword' });
    assert.equal(suggestCategory({ merchant: 'SWIGGY', type: 'expense', categories: ['Travel'] }), null);
    assert.equal(suggestCategory({ merchant: 'Some Unknown Shop', type: 'expense', categories: EXPENSE }), null);
    assert.equal(suggestCategory({ merchant: '', type: 'expense', categories: EXPENSE }), null);
  });

  test('short keywords only match exactly ("vi" is not "VIJAY SALES")', () => {
    const { suggestCategory } = C();
    assert.equal(suggestCategory({ merchant: 'VIJAY SALES', type: 'expense', categories: EXPENSE }), null);
  });

  test('history of saved transactions beats keywords', () => {
    const { suggestCategory } = C();
    const txs = [
      { type: 'expense', category: 'Groceries', merchant: 'SWIGGY INSTAMART' },
      { type: 'expense', category: 'Groceries', note: 'swiggy' },
    ];
    assert.deepEqual(suggestCategory({ merchant: 'Swiggy', type: 'expense', categories: EXPENSE, transactions: txs }), { category: 'Groceries', source: 'history' });
  });

  test('user correction is learned locally and reused', async () => {
    const { rememberMerchantCategory, loadMerchantMemory, suggestCategory, MERCHANT_MEMORY_KEY } = C();
    assert.ok(await rememberMerchantCategory(AsyncStorage, { merchant: 'swiggy@icici', type: 'expense', category: 'Office lunch' }));
    const { memory } = await loadMerchantMemory(AsyncStorage);
    assert.deepEqual(suggestCategory({ merchant: 'SWIGGY', type: 'expense', categories: EXPENSE, memory }), { category: 'Office lunch', source: 'learned' });
    // Learning is per type: an income from the same name is not affected.
    assert.equal(suggestCategory({ merchant: 'SWIGGY', type: 'income', categories: ['Other'], memory }), null);
    assert.ok(store.has(MERCHANT_MEMORY_KEY));
  });

  test('learning touches only its own key', async () => {
    resetStore({ transactions: '[{"id":"1"}]', monthlyBudget: '30000' });
    const before = new Map(store);
    await C().rememberMerchantCategory(AsyncStorage, { merchant: 'Swiggy', type: 'expense', category: 'Food' });
    for (const [k, v] of before) assert.equal(store.get(k), v);
    assert.equal(store.size, before.size + 1);
  });

  test('unreadable learning data is never overwritten', async () => {
    const { rememberMerchantCategory, MERCHANT_MEMORY_KEY } = C();
    resetStore({ [MERCHANT_MEMORY_KEY]: '{broken' });
    assert.equal(await rememberMerchantCategory(AsyncStorage, { merchant: 'Swiggy', type: 'expense', category: 'Food' }), false);
    assert.equal(store.get(MERCHANT_MEMORY_KEY), '{broken');
  });

  test('memory is capped, dropping the oldest entries', async () => {
    const { rememberMerchantCategory, loadMerchantMemory } = C();
    for (let i = 0; i < 505; i += 1) {
      await rememberMerchantCategory(AsyncStorage, { merchant: `shop${i}`, type: 'expense', category: 'Other' }, { now: i });
    }
    const { memory } = await loadMerchantMemory(AsyncStorage);
    assert.equal(Object.keys(memory).length, 500);
    assert.ok(!memory['expense:shop0']);
    assert.ok(memory['expense:shop504']);
  });
});

// ── Pipeline: OCR failures and unreadable screenshots ─────────────────────────────
describe('screenshot pipeline', () => {
  const PL = () => loadFresh('capture/pipeline.js');
  const GOOD = { text: '', lines: [
    { text: '₹500', top: 100, left: 300, bottom: 160 },
    { text: 'Paid to Swiggy', top: 200, left: 100, bottom: 230 },
    { text: '12 Dec 2026, 10:30 am', top: 260, left: 100, bottom: 285 },
    { text: 'UPI transaction ID', top: 400, left: 40, bottom: 420 },
    { text: '612345678901', top: 402, left: 600, bottom: 421 },
  ] };

  test('reads lines in visual order and joins side-by-side label/value', () => {
    const text = PL().ocrResultToText({ lines: [GOOD.lines[4], GOOD.lines[0], GOOD.lines[3], GOOD.lines[2], GOOD.lines[1]] });
    assert.equal(text, '₹500\nPaid to Swiggy\n12 Dec 2026, 10:30 am\nUPI transaction ID  612345678901');
  });

  test('successful screenshot parses and the picked copy is cleaned up', async () => {
    const cleaned = [];
    const out = await PL().captureFromImage('file:///cache/shot.png', {
      recognize: async () => GOOD, cleanup: async (u) => { cleaned.push(u); }, now: NOW,
    });
    assert.equal(out.ok, true);
    assert.equal(out.result.fields.amount.value, 500);
    assert.equal(out.result.source, 'screenshot');
    assert.deepEqual(cleaned, ['file:///cache/shot.png']);
  });

  test('OCR engine error → ocr_failed, still cleaned up', async () => {
    const cleaned = [];
    const out = await PL().captureFromImage('file:///cache/x.png', {
      recognize: async () => { throw new Error('decode failed'); }, cleanup: async (u) => { cleaned.push(u); },
    });
    assert.deepEqual(out, { ok: false, error: 'ocr_failed' });
    assert.equal(cleaned.length, 1);
  });

  test('expired temporary permission on a shared image → access_denied, and nothing is deleted', async () => {
    const err = Object.assign(new Error('Permission Denial'), { code: 'ERR_ACCESS_DENIED' });
    const out = await PL().captureFromImage('content://com.other.app/shot.png', { recognize: async () => { throw err; } });
    assert.deepEqual(out, { ok: false, error: 'access_denied' });
  });

  test('no OCR on this build → ocr_unavailable', async () => {
    assert.deepEqual(await PL().captureFromImage('file:///x.png', {}), { ok: false, error: 'ocr_unavailable' });
    const err = Object.assign(new Error('x'), { code: 'ocr_unavailable' });
    assert.deepEqual(await PL().captureFromImage('file:///x.png', { recognize: async () => { throw err; } }), { ok: false, error: 'ocr_unavailable' });
  });

  test('blank, blurry or text-free images → unreadable (nothing guessed)', async () => {
    for (const ocr of [{ text: '', lines: [] }, { text: 'Thank you', lines: [] }, { text: '|| ..', lines: [] }, null]) {
      const out = await PL().captureFromImage('file:///x.png', { recognize: async () => ocr });
      assert.deepEqual(out, { ok: false, error: 'unreadable' });
    }
  });

  test('cleanup failure does not break the result', async () => {
    const out = await PL().captureFromImage('file:///x.png', { recognize: async () => GOOD, cleanup: async () => { throw new Error('gone'); }, now: NOW });
    assert.equal(out.ok, true);
  });

  test('pasted text is capped and parsed as a message', () => {
    const r = PL().captureFromText(`Rs 500 debited from A/c XX1234 on 12-12-26 to swiggy@icici ${'x'.repeat(10000)}`, { now: NOW });
    assert.equal(r.source, 'sms');
    assert.equal(r.fields.amount.value, 500);
    assert.ok(r.text.length <= 5000);
  });
});

// ── Share inbox ───────────────────────────────────────────────────────────────────
describe('share into Thunder Wallet', () => {
  const S = () => loadFresh('capture/shareInbox.js');
  test('prefers an image, then text; other content is reported as unsupported', () => {
    const { pickSharePayload } = S();
    assert.deepEqual(pickSharePayload([{ shareType: 'text', value: 'Rs 5 debited' }, { shareType: 'image', value: 'content://x/1' }]), { kind: 'image', uri: 'content://x/1', skipped: 0 });
    assert.deepEqual(pickSharePayload([{ shareType: 'text', value: 'Rs 5 debited' }]), { kind: 'text', text: 'Rs 5 debited' });
    assert.deepEqual(pickSharePayload([{ shareType: 'file', value: 'content://x/doc.pdf' }]), { kind: 'unsupported' });
    assert.deepEqual(pickSharePayload([{ shareType: 'video', value: 'content://x/v.mp4' }]), { kind: 'unsupported' });
    assert.deepEqual(pickSharePayload([{ shareType: 'text', value: '   ' }]), { kind: 'unsupported' });
    assert.equal(pickSharePayload([]), null);
    assert.equal(pickSharePayload(undefined), null);
  });

  test('several images (SEND_MULTIPLE): the first is read, the rest are counted, none saved', () => {
    const { pickSharePayload } = S();
    const out = pickSharePayload([1, 2, 3].map((n) => ({ shareType: 'image', value: `content://x/${n}`, mimeType: 'image/png' })));
    assert.deepEqual(out, { kind: 'image', uri: 'content://x/1', skipped: 2 });
  });

  test('a missing or failing native module is handled', () => {
    const { readIncomingShare, clearIncomingShare } = S();
    assert.equal(readIncomingShare({}), null);
    assert.equal(readIncomingShare({ getSharedPayloads: () => { throw new Error('x'); } }), null);
    assert.doesNotThrow(() => clearIncomingShare({ clearSharedPayloads: () => { throw new Error('x'); } }));
  });
});

// ── Review form → saved transaction ───────────────────────────────────────────────
describe('user corrections and final transaction', () => {
  const R = () => loadFresh('capture/record.js');
  const base = { type: 'expense', amount: '500', date: new Date(2026, 11, 12, 10, 30).toISOString(), category: 'Food', note: 'Swiggy', merchant: 'SWIGGY', references: ['612345678901'], kind: 'debit' };

  test('builds the same record shape as manual entry, plus capture fields', () => {
    const tx = R().buildCapturedTransaction(base, { id: '1765500000000', source: 'sms' });
    assert.deepEqual(tx, {
      id: '1765500000000', category: 'Food', amount: -500, note: 'Swiggy', type: 'expense',
      date: base.date, recurring: null, merchant: 'SWIGGY', captureRefs: ['612345678901'], captureSource: 'sms',
    });
  });

  test('income is stored positive', () => {
    const tx = R().buildCapturedTransaction({ ...base, type: 'income', kind: 'credit', category: 'Gift' }, { id: 'x' });
    assert.equal(tx.amount, 500);
  });

  test('missing type, amount, date or category blocks saving', () => {
    const { validateCaptureForm } = R();
    assert.deepEqual(validateCaptureForm({ ...base, type: null }).errors, ['type']);
    assert.deepEqual(validateCaptureForm({ ...base, amount: '' }).errors, ['amount']);
    assert.deepEqual(validateCaptureForm({ ...base, amount: '0' }).errors, ['amount']);
    assert.deepEqual(validateCaptureForm({ ...base, date: null }).errors, ['date']);
    assert.deepEqual(validateCaptureForm({ ...base, category: '  ' }).errors, ['category']);
    assert.throws(() => R().buildCapturedTransaction({ ...base, date: null }));
  });

  test('saving a detected credit or refund as an expense needs explicit confirmation', () => {
    const { validateCaptureForm } = R();
    assert.deepEqual(validateCaptureForm({ ...base, kind: 'credit' }).warnings, ['credit_as_expense']);
    assert.deepEqual(validateCaptureForm({ ...base, kind: 'refund' }).warnings, ['refund_as_expense']);
    assert.deepEqual(validateCaptureForm({ ...base, type: 'income', kind: 'debit' }).warnings, ['debit_as_income']);
    assert.deepEqual(validateCaptureForm(base).warnings, []);
  });

  test('user-corrected values are what gets saved', () => {
    const r = loadFresh('capture/parseTransaction.js').parseTransaction('Rs 500 debited and Rs 50 debited as fee from A/c XX1234 on 12-12-26', { now: NOW });
    assert.equal(r.fields.amount.value, null);
    const form = { type: r.fields.type.value, amount: '550', date: r.fields.date.value, category: 'Bills', note: 'Corrected', kind: r.kind, references: r.fields.references };
    const tx = R().buildCapturedTransaction(form, { id: 'y', source: 'sms' });
    assert.equal(tx.amount, -550);
    assert.equal(tx.category, 'Bills');
    assert.equal(tx.note, 'Corrected');
    assert.equal(tx.merchant, undefined);
    assert.equal(tx.captureRefs, undefined);
  });

  test('a saved capture is read back by the existing wallet loader unchanged', async () => {
    const tx = R().buildCapturedTransaction(base, { id: '1', source: 'screenshot' });
    resetStore({ transactions: JSON.stringify([tx]) });
    const { loadWalletData } = loadFresh('WalletStorage.js');
    const { values, failedKeys } = await loadWalletData(AsyncStorage);
    assert.deepEqual(failedKeys, []);
    assert.deepEqual(values.transactions, [tx]);
  });
});
