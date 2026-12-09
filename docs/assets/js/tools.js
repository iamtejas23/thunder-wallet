/* Thunder Wallet free money calculators.
 * Everything runs in your browser. Nothing you type is stored, sent or logged.
 * Pure functions are exported for unit tests (tests/website-tools.test.js). */
(function (root) {
  'use strict';

  function num(v) {
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
    return isFinite(n) ? n : NaN;
  }
  function round2(n) { return Math.round(n * 100) / 100; }

  var PER_MONTH = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

  /* Monthly budget: income minus fixed costs and a savings share leaves flexible spending. */
  function monthlyBudget(o) {
    var income = num(o.income), fixed = num(o.fixed), pct = num(o.savingsPct === '' || o.savingsPct == null ? 0 : o.savingsPct),
        days = num(o.days === '' || o.days == null ? 30 : o.days);
    if ([income, fixed, pct, days].some(isNaN) || income < 0 || fixed < 0 || pct < 0 || pct > 100 || days <= 0) {
      return { error: 'Enter amounts of 0 or more and a savings share between 0 and 100.' };
    }
    var savings = round2(income * pct / 100);
    var flexible = round2(income - fixed - savings);
    return {
      savings: savings,
      flexible: flexible,
      perDay: round2(flexible / days),
      fixedShare: income > 0 ? round2(fixed / income * 100) : 0,
      overspent: flexible < 0
    };
  }

  /* Savings goal: months to reach a target at a fixed monthly amount (no interest). */
  function savingsGoal(o) {
    var target = num(o.target), saved = num(o.saved || 0), monthly = num(o.monthly || 0), months = num(o.months || 0);
    if ([target, saved, monthly, months].some(isNaN) || target <= 0 || saved < 0 || monthly < 0 || months < 0) {
      return { error: 'Enter a goal above 0 and amounts of 0 or more.' };
    }
    var remaining = round2(Math.max(target - saved, 0));
    var res = { remaining: remaining, reached: remaining === 0, progress: round2(Math.min(saved / target, 1) * 100) };
    res.monthsNeeded = remaining === 0 ? 0 : (monthly > 0 ? Math.ceil(remaining / monthly) : null);
    res.requiredMonthly = months > 0 ? round2(remaining / months) : null;
    return res;
  }

  /* Expense category percentages. items: [{name, amount}] */
  function categoryShares(items) {
    var clean = [];
    for (var i = 0; i < items.length; i++) {
      var a = num(items[i].amount);
      if (isNaN(a) || a < 0) return { error: 'Amounts must be numbers of 0 or more.' };
      if (a > 0) clean.push({ name: String(items[i].name || 'Category ' + (i + 1)).trim() || 'Category ' + (i + 1), amount: a });
    }
    var total = clean.reduce(function (s, x) { return s + x.amount; }, 0);
    if (total <= 0) return { error: 'Add at least one amount above 0.' };
    clean.sort(function (x, y) { return y.amount - x.amount; });
    return {
      total: round2(total),
      rows: clean.map(function (x) { return { name: x.name, amount: round2(x.amount), pct: round2(x.amount / total * 100) }; })
    };
  }

  /* Subscription cost. items: [{name, price, cycle}] cycle in weekly|monthly|quarterly|yearly */
  function subscriptionCost(items) {
    var rows = [];
    for (var i = 0; i < items.length; i++) {
      var p = num(items[i].price), f = PER_MONTH[items[i].cycle];
      if (isNaN(p) || p < 0 || !f) return { error: 'Prices must be numbers of 0 or more.' };
      if (p > 0) rows.push({ name: String(items[i].name || 'Subscription ' + (i + 1)).trim() || 'Subscription ' + (i + 1), monthly: round2(p * f), yearly: round2(p * f * 12) });
    }
    if (!rows.length) return { error: 'Add at least one price above 0.' };
    var m = rows.reduce(function (s, r) { return s + r.monthly; }, 0);
    return { rows: rows, monthly: round2(m), yearly: round2(rows.reduce(function (s, r) { return s + r.yearly; }, 0)) };
  }

  var api = { monthlyBudget: monthlyBudget, savingsGoal: savingsGoal, categoryShares: categoryShares, subscriptionCost: subscriptionCost };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof document === 'undefined') return;

  /* ---------- Browser bindings ---------- */
  var currencySel = document.getElementById('currency');
  function fmt(n) {
    var c = currencySel ? currencySel.value : 'EUR';
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: c }).format(n); }
    catch (e) { return n.toFixed(2) + ' ' + c; }
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
  function val(form, name) { var el = form.elements[name]; return el ? el.value : ''; }
  function show(out, html) { out.innerHTML = html; }
  function err(msg) { return '<p class="bad">' + esc(msg) + '</p>'; }  // the result box is already aria-live

  function bind(id, run) {
    var form = document.getElementById(id);
    if (!form) return;
    var out = document.getElementById(id + '-result');
    function go(e) { if (e) e.preventDefault(); show(out, run(form)); }
    form.addEventListener('submit', go);
    form.addEventListener('input', function () { if (out.dataset.live) go(); });
    form.addEventListener('submit', function () { out.dataset.live = '1'; });
    if (currencySel) currencySel.addEventListener('change', function () { if (out.dataset.live) go(); });
  }

  bind('budget', function (f) {
    var r = monthlyBudget({ income: val(f, 'income'), fixed: val(f, 'fixed'), savingsPct: val(f, 'savingsPct'), days: val(f, 'days') });
    if (r.error) return err(r.error);
    return '<p>Set aside for savings: <strong>' + fmt(r.savings) + '</strong></p>' +
      '<p>Left for flexible spending:</p><p class="big ' + (r.overspent ? 'bad' : 'good') + '">' + fmt(r.flexible) + '</p>' +
      (r.overspent ? '' : '<p>That is about <strong>' + fmt(r.perDay) + '</strong> per day.</p>') +
      '<p>Fixed costs use ' + r.fixedShare + '% of income.</p>' +
      (r.overspent ? '<p class="bad">Fixed costs and savings are more than your income.</p>' : '');
  });

  bind('goal', function (f) {
    var r = savingsGoal({ target: val(f, 'target'), saved: val(f, 'saved'), monthly: val(f, 'monthly'), months: val(f, 'months') });
    if (r.error) return err(r.error);
    if (r.reached) return '<p class="big good">Goal reached</p><p>You have already saved the full amount.</p>';
    var html = '<p>Still to save: <strong>' + fmt(r.remaining) + '</strong> (' + r.progress + '% done)</p>' +
      '<div class="bar" aria-hidden="true"><span style="width:' + r.progress + '%"></span></div>';
    if (r.monthsNeeded !== null) html += '<p class="big">' + r.monthsNeeded + ' month' + (r.monthsNeeded === 1 ? '' : 's') + '</p><p>at ' + fmt(num(val(f, 'monthly'))) + ' per month.</p>';
    if (r.requiredMonthly !== null) html += '<p>To finish in ' + esc(val(f, 'months')) + ' months, save <strong>' + fmt(r.requiredMonthly) + '</strong> per month.</p>';
    if (r.monthsNeeded === null && r.requiredMonthly === null) html += '<p>Add a monthly amount or a number of months to see a timeline.</p>';
    return html;
  });

  function rowsOf(listId, fields) {
    var items = [];
    document.querySelectorAll('#' + listId + ' .item').forEach(function (row) {
      var o = {};
      fields.forEach(function (k) { var el = row.querySelector('[data-k="' + k + '"]'); o[k] = el ? el.value : ''; });
      items.push(o);
    });
    return items;
  }

  bind('shares', function () {
    var r = categoryShares(rowsOf('shares-list', ['name', 'amount']).filter(function (x) { return x.amount !== ''; }));
    if (r.error) return err(r.error);
    return '<p>Total: <strong>' + fmt(r.total) + '</strong></p>' + r.rows.map(function (x) {
      return '<p>' + esc(x.name) + ': <strong>' + x.pct + '%</strong> (' + fmt(x.amount) + ')</p><div class="bar" aria-hidden="true"><span style="width:' + x.pct + '%"></span></div>';
    }).join('');
  });

  bind('subs', function () {
    var r = subscriptionCost(rowsOf('subs-list', ['name', 'price', 'cycle']).filter(function (x) { return x.price !== ''; }));
    if (r.error) return err(r.error);
    return '<p>Per month:</p><p class="big">' + fmt(r.monthly) + '</p><p>Per year: <strong>' + fmt(r.yearly) + '</strong></p>' +
      r.rows.map(function (x) { return '<p>' + esc(x.name) + ': ' + fmt(x.monthly) + ' / month, ' + fmt(x.yearly) + ' / year</p>'; }).join('');
  });

  /* "Add row" buttons clone the last row of a list and clear its values. */
  document.querySelectorAll('[data-add-row]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var list = document.getElementById(btn.getAttribute('data-add-row'));
      var rows = list.querySelectorAll('.item');
      var last = rows[rows.length - 1];
      var copy = last.cloneNode(true);
      var n = rows.length + 1;
      copy.querySelectorAll('input,select,label').forEach(function (el) {
        if (el.id) el.id = el.id.replace(/\d+$/, n);
        if (el.htmlFor) el.htmlFor = el.htmlFor.replace(/\d+$/, n);
        if (el.tagName === 'INPUT') el.value = '';
        if (el.tagName === 'LABEL') el.textContent = el.textContent.replace(/\d+$/, n);
      });
      list.appendChild(copy);
      var first = copy.querySelector('input');
      if (first) first.focus();
    });
  });
})(this);
