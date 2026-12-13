// Smart Expense Capture: from the reviewed form to a saved transaction.
//
// The record has exactly the shape manual entry creates
//   { id, category, amount, note, type, date, recurring }
// plus optional capture fields that older versions simply ignore:
//   merchant       counterparty read from the message (used for duplicates and learning)
//   captureRefs    UPI / bank reference numbers (strongest duplicate signal)
//   captureSource  'sms' | 'screenshot'
//   currency       ISO code the message was written in ('INR', 'EUR', …), when known.
//                  It records what the message said; the amount is never converted,
//                  and the wallet keeps showing amounts in its own display currency.
// Validation matches manual entry (category required, amount > 0) and adds the
// capture rules: a type and a real date must be chosen explicitly.

import { parseAmount } from '../CurrencyContext';
import { KIND } from './parseTransaction';
import { normalizeRef } from './duplicates';
import { CAPTURE_CURRENCIES } from './currency';

export const FORM_ERROR = Object.freeze({
  TYPE: 'type',
  AMOUNT: 'amount',
  DATE: 'date',
  CATEGORY: 'category',
  CURRENCY: 'currency',
});

// Cases that need an explicit "yes, I mean that" from the user before saving.
export const FORM_WARNING = Object.freeze({
  CREDIT_AS_EXPENSE: 'credit_as_expense',
  REFUND_AS_EXPENSE: 'refund_as_expense',
  DEBIT_AS_INCOME: 'debit_as_income',
  // The payment is in another currency than the wallet shows; nothing is converted.
  CURRENCY_MISMATCH: 'currency_mismatch',
});

export const isCaptureCurrency = (code) => CAPTURE_CURRENCIES.includes(code);

/**
 * @param {{ type: string|null, amount: string, date: string|null, category: string,
 *           note?: string, merchant?: string, references?: string[], kind?: string,
 *           currency?: string|null, currencyRequired?: boolean }} form
 *   currencyRequired: the message's currency was unclear ("$", or two currencies), so one must be chosen.
 * @param {{ walletCurrency?: string }} [options]
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function validateCaptureForm(form, { walletCurrency } = {}) {
  const errors = [];
  const warnings = [];
  if (form.type !== 'expense' && form.type !== 'income') errors.push(FORM_ERROR.TYPE);
  const amount = parseAmount(form.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.push(FORM_ERROR.AMOUNT);
  const d = form.date ? new Date(form.date) : null;
  if (!d || Number.isNaN(d.getTime())) errors.push(FORM_ERROR.DATE);
  if (!String(form.category || '').trim()) errors.push(FORM_ERROR.CATEGORY);
  if (form.currency != null && !isCaptureCurrency(form.currency)) errors.push(FORM_ERROR.CURRENCY);
  else if (form.currencyRequired && !form.currency) errors.push(FORM_ERROR.CURRENCY);

  if (form.type === 'expense' && form.kind === KIND.CREDIT) warnings.push(FORM_WARNING.CREDIT_AS_EXPENSE);
  if (form.type === 'expense' && form.kind === KIND.REFUND) warnings.push(FORM_WARNING.REFUND_AS_EXPENSE);
  if (form.type === 'income' && form.kind === KIND.DEBIT) warnings.push(FORM_WARNING.DEBIT_AS_INCOME);
  if (form.currency && walletCurrency && form.currency !== walletCurrency) warnings.push(FORM_WARNING.CURRENCY_MISMATCH);
  return { errors, warnings };
}

/**
 * Build the transaction to save. Throws if the form is invalid, so a caller
 * cannot skip validation by accident.
 */
export function buildCapturedTransaction(form, { id = `${Date.now()}`, source } = {}) {
  const { errors } = validateCaptureForm(form);
  if (errors.length) throw new Error(`Invalid capture form: ${errors.join(', ')}`);
  const amount = parseAmount(form.amount);
  const merchant = String(form.merchant || '').trim();
  const note = String(form.note ?? '').trim();
  const refs = [...new Set((form.references || []).map(normalizeRef).filter((r) => r.length >= 6))];

  const tx = {
    id: String(id),
    category: String(form.category).trim(),
    amount: form.type === 'expense' ? -Math.abs(amount) : Math.abs(amount),
    note,
    type: form.type,
    date: new Date(form.date).toISOString(),
    recurring: null,
  };
  if (merchant) tx.merchant = merchant;
  if (refs.length) tx.captureRefs = refs;
  if (source === 'sms' || source === 'screenshot') tx.captureSource = source;
  if (isCaptureCurrency(form.currency)) tx.currency = form.currency;
  return tx;
}
