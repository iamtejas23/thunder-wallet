// Smart Expense Capture: amount accuracy on real-world formats and OCR output.
//
// The "OCR" fixtures below are the exact text the app's on-device recogniser
// (ML Kit, bundled Latin model) returned on the Android emulator for synthetic
// Google Pay-style receipts rendered with placeholder names and numbers. No real
// screenshots or transaction details are used.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadFresh } = require('./setup');

const P = () => loadFresh('capture/parseTransaction.js');
const NOW = new Date(2026, 11, 13, 12, 0); // 13 Dec 2026, local time
const parse = (text, source = 'sms') => P().parseTransaction(text, { source, now: NOW });

// Text ML Kit returned for a synthetic Google Pay receipt; `amountLine` is what it read for the big amount.
const GPAY_DETAILS = 'Completed\n12 Dec 2026, 10:30 am\nState Bank of India 1234\nUPI transaction ID\n612345678901\nTo: RAHUL SHARMA\nGoogle Pay • rahul.sharma@okicici\nFrom: TEST USER (State Bank of India)\ntest.user@oksbi\nGoogle transaction ID\nCICAg0Cxk4XyQw';
const gpaySent = (amountLine) => `RS\nTo RAHUL SHARMA\n+91 98765 43210\n${amountLine == null ? '' : `${amountLine}\n`}${GPAY_DETAILS}`;
const gpayReceived = (amountLine) => `RS\nFrom RAHUL SHARMA\n+91 98765 43210\n${amountLine}\nCompleted\n12 Dec 2026, 10:30 am\nUPI transaction ID\n612345678901\nTo: TEST USER (State Bank of India)\ntest.user@oksbi\nFrom: RAHUL SHARMA\nGoogle Pay • rahul.sharma@okicici`;

// ── The reported failures ─────────────────────────────────────────────────────────
describe('reported failure: "1 Rs" sent to another user', () => {
  for (const msg of [
    'Sent 1 Rs to RAHUL SHARMA on 12-12-26',
    'You paid 1 Rs to RAHUL SHARMA on 12-12-26',
    '1Rs sent to rahul.sharma@okicici on 12-12-26',
  ]) {
    test(msg, () => {
      const r = parse(msg);
      assert.equal(r.fields.amount.value, 1);
      assert.equal(r.fields.currency.value, 'INR');
      assert.equal(r.fields.type.value, 'expense');
    });
  }
});

describe('reported failure: Google Pay screenshot (real OCR output)', () => {
  test('"₹1" read as "71": both readings offered, 71 is never chosen silently', () => {
    const r = parse(gpaySent('71'), 'screenshot');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.fields.amount.confidence, 'ambiguous');
    assert.deepEqual(r.fields.amount.options, [1, 71]);
    assert.ok(r.flags.includes('amount_symbol_misread'));
    assert.ok(!r.flags.includes('amount_without_currency'));
    assert.equal(r.status, 'needs_input');
  });

  test('the receipt header gives the direction and the payee', () => {
    const r = parse(gpaySent('71'), 'screenshot');
    assert.equal(r.fields.type.value, 'expense');
    assert.equal(r.fields.type.confidence, 'medium');
    assert.equal(r.fields.merchant.value, 'RAHUL SHARMA');
    assert.equal(r.evidence.direction, 'screen_header');
  });

  test('UPI receipt with no currency shown is rupees, marked for checking', () => {
    const r = parse(gpaySent('71'), 'screenshot');
    assert.deepEqual([r.fields.currency.value, r.fields.currency.confidence], ['INR', 'medium']);
    assert.ok(r.flags.includes('currency_from_upi'));
  });

  test('"₹10" → "710" and "₹349" → "7349" are asked too', () => {
    assert.deepEqual(parse(gpaySent('710'), 'screenshot').fields.amount.options, [10, 710]);
    assert.deepEqual(parse(gpaySent('7349'), 'screenshot').fields.amount.options, [349, 7349]);
  });

  test('₹ dropped by OCR ("11", "100", "1,234.50"): value kept, marked Check', () => {
    for (const [line, value] of [['11', 11], ['100', 100], ['1,234.50', 1234.5]]) {
      const r = parse(gpaySent(line), 'screenshot');
      assert.equal(r.fields.amount.value, value, line);
      assert.equal(r.fields.amount.confidence, 'low', line);
    }
  });

  test('amount line lost by OCR: amount stays missing, nothing invented from other numbers', () => {
    const r = parse(gpaySent(null), 'screenshot');
    assert.equal(r.fields.amount.value, null);
    assert.equal(r.fields.amount.confidence, 'missing');
    assert.equal(r.status, 'needs_input');
  });

  test('received screen is income from the sender', () => {
    const r = parse(gpayReceived('71'), 'screenshot');
    assert.equal(r.fields.type.value, 'income');
    assert.equal(r.fields.merchant.value, 'RAHUL SHARMA');
    assert.deepEqual(r.fields.amount.options, [1, 71]);
  });

  test('₹ read correctly: a normal medium-confidence amount', () => {
    const r = parse(gpaySent('₹1'), 'screenshot');
    assert.equal(r.fields.amount.value, 1);
    assert.equal(r.fields.amount.confidence, 'medium');
    assert.equal(r.fields.currency.value, 'INR');
    assert.equal(r.status, 'review');
  });

  test('a real amount starting with 7 but with a ₹ sign is not questioned', () => {
    const r = parse(gpaySent('₹75'), 'screenshot');
    assert.equal(r.fields.amount.value, 75);
  });
});

// ── Indian formats ────────────────────────────────────────────────────────────────
describe('Indian amount formats', () => {
  const cases = [
    ['1Rs', 1], ['1 Rs', 1], ['Rs1', 1], ['Rs.1', 1], ['Rs. 1', 1], ['₹1', 1], ['₹ 1', 1], ['INR 1', 1], ['1 INR', 1],
    ['₹5', 5], ['₹10', 10], ['Rs 10/-', 10], ['₹1,234.50', 1234.5], ['Rs 1,23,456.78', 123456.78], ['INR 1,00,000.00', 100000],
  ];
  for (const [amount, value] of cases) {
    test(`${amount} debited`, () => {
      const r = parse(`${amount} debited from A/c XX1234 on 12-12-26 to VPA shop.example@okaxis. UPI Ref 612345678901`);
      assert.equal(r.fields.amount.value, value);
      assert.equal(r.fields.amount.confidence, 'high');
      assert.equal(r.fields.currency.value, 'INR');
    });
  }

  test('₹1 is a real payment, not filtered out as too small', () => {
    const r = parse('You paid ₹1 to RAHUL SHARMA on 12 Dec 2026. UPI Ref 612345678901');
    assert.equal(r.fields.amount.value, 1);
    assert.equal(r.fields.amount.confidence, 'high');
    assert.notEqual(r.status, 'needs_input');
  });

  test('"1 Rs" with a balance: the balance is still ignored', () => {
    const r = parse('1 Rs debited from A/c XX1234 on 12-12-26. Avl Bal 10,250 Rs');
    assert.equal(r.fields.amount.value, 1);
    assert.equal(r.fields.balance, 10250);
  });
});

// ── International formats ─────────────────────────────────────────────────────────
describe('international amount formats', () => {
  const cases = [
    ['€12,50', 12.5, 'EUR'], ['12,50 €', 12.5, 'EUR'], ['EUR 12.50', 12.5, 'EUR'],
    ['£12.50', 12.5, 'GBP'], ['GBP 12.50', 12.5, 'GBP'],
    ['USD 45.99', 45.99, 'USD'], ['US$45.99', 45.99, 'USD'],
    ['C$45.99', 45.99, 'CAD'], ['CAD 45.99', 45.99, 'CAD'],
    ['A$45.99', 45.99, 'AUD'], ['AUD 45.99', 45.99, 'AUD'],
    ["CHF 1'234.50", 1234.5, 'CHF'],
  ];
  for (const [amount, value, code] of cases) {
    test(`${amount} spent`, () => {
      const r = parse(`You spent ${amount} at EXAMPLE STORE on 12/12/2026 with card ending 1234.`);
      assert.equal(r.fields.amount.value, value);
      assert.equal(r.fields.currency.value, code);
      assert.equal(r.fields.type.value, 'expense');
    });
  }

  test('$45.99 keeps the amount but asks which dollar', () => {
    const r = parse('You spent $45.99 at EXAMPLE STORE on 12/12/2026 with card ending 1234.');
    assert.equal(r.fields.amount.value, 45.99);
    assert.equal(r.fields.currency.value, null);
    assert.deepEqual(r.fields.currency.options, ['USD', 'CAD', 'AUD']);
  });

  test('no decimals are invented: "€12" stays 12', () => {
    assert.equal(parse('You spent €12 at EXAMPLE STORE on 12/12/2026').fields.amount.value, 12);
  });
});

// ── OCR slips ─────────────────────────────────────────────────────────────────────
describe('OCR corrections on amount lines only', () => {
  test('O for 0 and l for 1 inside an amount line', () => {
    const r = parse(gpaySent('₹1O0'), 'screenshot');
    assert.equal(r.fields.amount.value, 100);
    assert.equal(r.fields.amount.confidence, 'low');
    assert.ok(r.flags.includes('amount_ocr_corrected'));
    assert.deepEqual(r.evidence.ocrCorrections, [{ from: '₹1O0', to: '₹100' }]);
  });

  test('spaces inside an amount ("₹ 1, 234 . 50")', () => {
    const r = parse('Paid to\nRAHUL SHARMA\n₹ 1, 234 . 50\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.amount.value, 1234.5);
    assert.ok(r.flags.includes('amount_ocr_corrected'));
  });

  test('merchant names, UPI IDs and reference IDs are never altered', () => {
    const r = parse('Paid to\nBOOK CAFE 1O1\ncafe1O1@okicici\n₹250\n12 Dec 2026\nGoogle transaction ID\nCICAg0Cxk4XyQw', 'screenshot');
    assert.equal(r.fields.merchant.value, 'BOOK CAFE 1O1');
    assert.match(r.text, /cafe1O1@okicici/);
    assert.match(r.text, /CICAg0Cxk4XyQw/);
    assert.deepEqual(r.evidence.ocrCorrections, []);
  });

  test('a line of letters is not turned into an amount ("FI", "Ol")', () => {
    for (const line of ['FI', 'Ol', 'IO']) {
      const r = parse(gpaySent(line), 'screenshot');
      assert.equal(r.fields.amount.value, null, line);
      assert.deepEqual(r.fields.amount.options, [], line);
    }
  });

  test('a look-alike letter for ₹ ("F349") is still a low-confidence amount, without assuming INR from it', () => {
    const r = parse('Paid to\nZomato\nF349\n12 Dec 2026, 8:45 pm', 'screenshot');
    assert.equal(r.fields.amount.value, 349);
    assert.equal(r.fields.amount.confidence, 'low');
    assert.equal(r.fields.currency.value, null);
  });

  test('SMS text is never "corrected"', () => {
    const r = parse('Rs 1O0 debited from A/c XX1234 on 12-12-26');
    assert.notEqual(r.fields.amount.value, 100);
  });
});

// ── Context: unrelated numbers, balances ──────────────────────────────────────────
describe('unrelated numbers and balances in screenshots', () => {
  test('phone, account digits, date, time, UPI ID, reference and Google ID are not amounts', () => {
    const r = parse(gpaySent('₹250'), 'screenshot');
    assert.equal(r.fields.amount.value, 250);
    assert.deepEqual(r.fields.amount.options, []);
    assert.deepEqual(r.evidence.amounts.map((a) => a.value), [250]);
    assert.equal(r.fields.references[0], '612345678901');
  });

  test('a balance on the line below a payment does not swallow the payment', () => {
    const r = parse('Paid to\nSWIGGY\n₹500\nAvailable balance\n₹10,000\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.balance, 10000);
  });

  test('a balance labelled on the line above is never the amount', () => {
    const r = parse('Available balance\n10,000\nPaid to SWIGGY\n500\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.amount.value, 500);
    assert.equal(r.fields.balance, 10000);
  });

  test('two different payment-looking amounts: the user chooses', () => {
    const r = parse('Paid to\nSWIGGY\n₹500\nCashback won\n₹25\n12 Dec 2026', 'screenshot');
    assert.ok(r.fields.amount.value === 500 || r.fields.amount.confidence === 'ambiguous');
    assert.notEqual(r.fields.amount.value, 25);
  });

  test('evidence explains every candidate', () => {
    const r = parse('Paid to SWIGGY\n₹500\nAvailable balance\n₹10,000\n12 Dec 2026', 'screenshot');
    assert.deepEqual(r.evidence.amounts.map((a) => [a.value, a.role]), [[500, 'transaction'], [10000, 'balance']]);
  });
});

// ── Direction ─────────────────────────────────────────────────────────────────────
describe('direction from screenshot headers', () => {
  test('both "To" and "From" headers: direction is not decided', () => {
    const r = parse('To RAHUL SHARMA\nFrom TEST USER\n₹1\nCompleted\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.type.value, null);
  });

  test('a header without any completed/paid status is not enough', () => {
    const r = parse('To RAHUL SHARMA\n₹1\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.type.value, null);
  });

  test('"To:" detail rows (with a colon) never decide the direction', () => {
    const r = parse('₹1\nCompleted\nTo: RAHUL SHARMA\nFrom: TEST USER\n12 Dec 2026', 'screenshot');
    assert.equal(r.fields.type.value, null);
  });

  test('a failed payment screen stays "not a transaction"', () => {
    const r = parse('To RAHUL SHARMA\n₹1\nPayment failed\n12 Dec 2026', 'screenshot');
    assert.equal(r.status, 'not_transaction');
  });

  test('the same amount with opposite headers gives opposite types (never from the amount)', () => {
    assert.equal(parse(gpaySent('₹1'), 'screenshot').fields.type.value, 'expense');
    assert.equal(parse(gpayReceived('₹1'), 'screenshot').fields.type.value, 'income');
  });
});

// ── Sharing and pipeline ──────────────────────────────────────────────────────────
describe('sharing a screenshot', () => {
  const S = () => loadFresh('capture/shareInbox.js');

  test('an image whose provider reports a vague type is still read', () => {
    const { pickSharePayload } = S();
    assert.deepEqual(pickSharePayload([{ shareType: 'file', mimeType: 'application/octet-stream', value: 'content://pay.example/share/123' }]),
      { kind: 'image', uri: 'content://pay.example/share/123', skipped: 0 });
    assert.deepEqual(pickSharePayload([{ shareType: 'file', mimeType: 'application/octet-stream', value: 'content://x/receipt.png' }]).kind, 'image');
  });

  test('documents, videos and specific non-image types stay unsupported', () => {
    const { pickSharePayload } = S();
    assert.deepEqual(pickSharePayload([{ shareType: 'file', mimeType: 'application/pdf', value: 'content://x/1' }]), { kind: 'unsupported' });
    assert.deepEqual(pickSharePayload([{ shareType: 'file', mimeType: 'application/octet-stream', value: 'content://x/a.pdf' }]), { kind: 'unsupported' });
    assert.deepEqual(pickSharePayload([{ shareType: 'video', mimeType: 'video/mp4', value: 'content://x/v' }]), { kind: 'unsupported' });
  });

  test('the recognised text is kept on the result for review and debugging', async () => {
    const { captureFromImage } = loadFresh('capture/pipeline.js');
    const ocr = { lines: [
      { text: 'To RAHUL SHARMA', top: 420, left: 340, bottom: 470 },
      { text: '71', top: 620, left: 460, bottom: 750 },
      { text: 'Completed', top: 818, left: 440, bottom: 860 },
      { text: '12 Dec 2026, 10:30 am', top: 930, left: 360, bottom: 970 },
      { text: 'UPI transaction ID', top: 1190, left: 110, bottom: 1220 },
      { text: '612345678901', top: 1270, left: 110, bottom: 1310 },
    ] };
    const out = await captureFromImage('file:///cache/x.png', { recognize: async () => ocr, now: NOW });
    assert.equal(out.ok, true);
    assert.equal(out.result.ocrText, 'To RAHUL SHARMA\n71\nCompleted\n12 Dec 2026, 10:30 am\nUPI transaction ID\n612345678901');
    assert.deepEqual(out.result.fields.amount.options, [1, 71]);
    assert.equal(out.result.fields.type.value, 'expense');
  });
});

// ── Safeguards still hold ─────────────────────────────────────────────────────────
describe('existing safeguards with the new extraction', () => {
  test('a Google Pay receipt with a saved reference is an exact duplicate', () => {
    const r = parse(gpaySent('₹1'), 'screenshot');
    const { findPossibleDuplicates } = loadFresh('capture/duplicates.js');
    const saved = [{ id: 'a', type: 'expense', amount: -1, date: new Date(2026, 11, 12, 10, 30).toISOString(), category: 'Other', note: 'RAHUL SHARMA', captureRefs: ['612345678901'] }];
    const m = findPossibleDuplicates({ type: 'expense', amount: 1, date: r.fields.date.value, merchant: r.fields.merchant.value, references: r.fields.references }, saved);
    assert.equal(m[0].level, 'exact');
  });

  test('money received from a screenshot needs confirmation before saving as an expense', () => {
    const r = parse(gpayReceived('₹1'), 'screenshot');
    const { validateCaptureForm, FORM_WARNING } = loadFresh('capture/record.js');
    const w = validateCaptureForm({ type: 'expense', amount: '1', date: r.fields.date.value, category: 'Other', kind: r.kind }).warnings;
    assert.ok(w.includes(FORM_WARNING.CREDIT_AS_EXPENSE));
  });

  test('a refund screenshot is a refund, not a new expense', () => {
    const r = parse('Refund received\n₹1\nFrom AMAZON\nCompleted\n12 Dec 2026', 'screenshot');
    assert.equal(r.kind, 'refund');
    assert.equal(r.fields.type.value, null);
  });

  test('a balance-only SMS in "Rs" suffix form is not a transaction', () => {
    const r = parse('Avl Bal in A/c XX1234 is 10,250 Rs as on 12-12-26');
    assert.equal(r.status, 'not_transaction');
  });
});
