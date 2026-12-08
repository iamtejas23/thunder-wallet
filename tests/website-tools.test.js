// Unit tests for the website calculators in docs/assets/js/tools.js (pure functions only).
const test = require('node:test');
const assert = require('node:assert/strict');
const t = require('../docs/assets/js/tools.js');

test('monthly budget: worked example from the tools page', () => {
  const r = t.monthlyBudget({ income: 2800, fixed: 1450, savingsPct: 15, days: 30 });
  assert.equal(r.savings, 420);
  assert.equal(r.flexible, 930);
  assert.equal(r.perDay, 31);
  assert.equal(r.overspent, false);
});

test('monthly budget: overspending and invalid input', () => {
  assert.equal(t.monthlyBudget({ income: 1000, fixed: 1200, savingsPct: 0, days: 30 }).overspent, true);
  assert.ok(t.monthlyBudget({ income: 'abc', fixed: 1, savingsPct: 1 }).error);
  assert.ok(t.monthlyBudget({ income: 100, fixed: 1, savingsPct: 120 }).error);
  assert.ok(t.monthlyBudget({ income: -5, fixed: 1, savingsPct: 1 }).error);
  assert.ok(t.monthlyBudget({ income: 100, fixed: 1, savingsPct: 1, days: 0 }).error);
});

test('savings goal: months needed and required monthly amount', () => {
  const r = t.savingsGoal({ target: 3000, saved: 600, monthly: 200, months: 8 });
  assert.equal(r.remaining, 2400);
  assert.equal(r.monthsNeeded, 12);
  assert.equal(r.requiredMonthly, 300);
  assert.equal(r.progress, 20);
  assert.equal(t.savingsGoal({ target: 1000, saved: 100, monthly: 300 }).monthsNeeded, 3); // rounds up
});

test('savings goal: reached, no timeline, invalid', () => {
  assert.equal(t.savingsGoal({ target: 500, saved: 800 }).reached, true);
  const r = t.savingsGoal({ target: 500, saved: 0 });
  assert.equal(r.monthsNeeded, null);
  assert.equal(r.requiredMonthly, null);
  assert.ok(t.savingsGoal({ target: 0 }).error);
});

test('category shares: sorted percentages from the example', () => {
  const r = t.categoryShares([
    { name: 'Rent', amount: 950 }, { name: 'Groceries', amount: 320 },
    { name: 'Transport', amount: 140 }, { name: 'Eating out', amount: 190 },
  ]);
  assert.equal(r.total, 1600);
  assert.deepEqual(r.rows.map((x) => x.name), ['Rent', 'Groceries', 'Eating out', 'Transport']);
  assert.equal(r.rows[0].pct, 59.38);
  assert.ok(Math.abs(r.rows.reduce((s, x) => s + x.pct, 0) - 100) < 0.05);
  assert.ok(t.categoryShares([{ name: 'x', amount: 0 }]).error);
  assert.ok(t.categoryShares([{ name: 'x', amount: -1 }]).error);
});

test('subscription cost: mixed billing cycles from the example', () => {
  const r = t.subscriptionCost([
    { name: 'A', price: 10.99, cycle: 'monthly' }, { name: 'B', price: 5.99, cycle: 'monthly' },
    { name: 'C', price: 89, cycle: 'yearly' },
  ]);
  assert.equal(r.monthly, 24.4);
  assert.equal(r.yearly, 292.76);
  assert.equal(t.subscriptionCost([{ name: 'W', price: 3, cycle: 'weekly' }]).yearly, 156);
  assert.equal(t.subscriptionCost([{ name: 'Q', price: 30, cycle: 'quarterly' }]).monthly, 10);
  assert.ok(t.subscriptionCost([{ name: 'x', price: 5, cycle: 'daily' }]).error);
  assert.ok(t.subscriptionCost([]).error);
});

test('calculator script makes no network requests and stores nothing', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../docs/assets/js/tools.js'), 'utf8');
  for (const api of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'localStorage', 'sessionStorage', 'document.cookie', 'WebSocket']) {
    assert.equal(src.includes(api), false, `tools.js must not use ${api}`);
  }
});
