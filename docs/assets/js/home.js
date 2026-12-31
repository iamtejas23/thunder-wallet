/* Thunder Wallet homepage: acted-out scenes and the working message reader.
 * The reader is the app's own code (capture.js). No tracking, no network requests. */
(function () {
  'use strict';
  const REDUCED = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const CURSOR = '<svg class="cursor" viewBox="0 0 18 22"><path d="M2 1v16l4-4 3 7 3-1-3-7h6z" fill="#111" stroke="#fff" stroke-width="1.4"/></svg>';
  const TOUCH = '<i class="touch"></i>';
  const inr = (n) => '₹' + Math.round(n).toLocaleString('en-US');

  /* ---------- scaled, looping stage ---------- */
  function stage(el, o) {
    o = { smallW: 358, smallH: o.h, below: 480, ...o };
    el.innerHTML = `<div class="stage">${o.html}</div>`;
    const box = el.firstChild;
    let k = 1, seen = false;
    const fit = () => {
      const cw = el.clientWidth;
      if (!cw) return;
      const small = cw < o.below, W = small ? o.smallW : o.w, H = small ? o.smallH : o.h;
      k = small ? Math.min(cw / W, 1.4) : cw / W;
      el.classList.toggle('small', small);
      el.style.aspectRatio = 'auto';
      el.style.height = H * k + 'px';
      box.style.cssText = `width:${W}px;height:${H}px;transform:translateX(${(cw - W * k) / 2}px) scale(${k})`;
    };
    new ResizeObserver(fit).observe(el);
    fit();
    new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; }, { threshold: 0.15 }).observe(el);
    const s = {
      $: (q) => box.querySelector(q),
      $$: (q) => [...box.querySelectorAll(q)],
      on: (e, v = true, key = 'on') => e.toggleAttribute('data-' + key, v),
      wait: (ms) => new Promise((r) => { const go = () => (seen && !document.hidden ? setTimeout(r, ms) : setTimeout(go, 250)); go(); }),
      at(e, fx = 0.5, fy = 0.5) { const a = box.getBoundingClientRect(), b = e.getBoundingClientRect(); return [(b.left - a.left + b.width * fx) / k, (b.top - a.top + b.height * fy) / k]; },
      move(q, e, fx, fy) { const [x, y] = s.at(e, fx, fy); s.$(q).style.transform = `translate(${x}px,${y}px)`; },
      async press(e) { s.on(e, true, 'press'); await s.wait(160); s.on(e, false, 'press'); },
      async tap(e) { s.move('.touch', e); s.on(s.$('.touch')); await s.wait(700); await s.press(e); s.on(s.$('.touch'), false); },
      fly(text, from, to) {
        const f = document.createElement('span'); f.className = 'fly'; f.textContent = text; box.append(f);
        const a = s.at(from), b = s.at(to, 0.5, 0.35), t = (x, y, z) => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${z})`;
        return f.animate([{ transform: t(...a, 0.5), opacity: 0 }, { transform: t((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 20, 1), opacity: 1, offset: 0.5 }, { transform: t(...b, 0.4), opacity: 0 }],
          { duration: 900, easing: 'cubic-bezier(.5,0,.3,1)' }).finished.then(() => f.remove());
      },
      async count(from, to, ms, draw) { const n = Math.max(1, Math.round(ms / 30)); for (let i = 1; i <= n; i++) { const p = i / n; draw(from + (to - from) * (1 - (1 - p) ** 3)); await s.wait(30); } },
    };
    if (o.still) o.still(s);
    if (REDUCED) s.$$('.cursor,.touch').forEach((e) => e.remove());
    else if (o.loop) (async () => { for (;;) await o.loop(s); })();
  }

  /* ---------- pieces of the app ---------- */
  const COL = { Food: '#ffd9c7', Salary: '#cfe9e2', Shopping: '#e3d9f7', Groceries: '#dcebc4', Travel: '#cfe3f5', Bills: '#fdebb5' };
  const row = (cat, sub, amt, income) => `<div class="row"><i style="--c:${COL[cat]}">${cat[0]}</i><span>${cat}<small>${sub}</small></span><em${income ? ' class="in"' : ''}>${income ? '+' : '-'}${inr(amt)}</em></div>`;
  const phone = (body, over = '') => `<div class="phone"><div class="scr"><div class="stat"><span>9:41</span><i></i></div><div class="app">${body}</div>${over}</div></div>`;
  const PAST = [row('Salary', '1 Dec', 75000, true), row('Shopping', 'Yesterday', 1200), row('Groceries', 'Yesterday', 860), row('Travel', '10 Dec', 240)];
  const home = (bal, spent, rows) => `<div class="title">Thunder Wallet<i class="logo"></i></div>
    <div class="bal"><small>Balance</small><strong class="b">${inr(bal)}</strong><div><span><small>Income</small>₹75,000</span><span><small>Spent</small><span class="sp">${inr(spent)}</span></span></div></div>
    <div class="acts"><span>Expense</span><span>Income</span><span>Message</span></div><div class="sub">Recent</div><div class="rows">${rows}</div>`;
  const bill = (id, name, sub, amt, paid) => `<div class="row bill" id="${id}"><i>${name[0]}</i><span>${name}<small>${sub} · ${inr(amt)}</small></span><b class="pay"${paid ? ' data-done' : ''}>${paid ? 'Paid' : 'Pay'}</b></div>`;
  const bills = (p = 'b') => `<div class="title">Bills</div><div class="duo"><div><small>Unpaid</small><strong class="un">₹2,039</strong></div><div><small>Paid</small><strong class="pd">₹12,349</strong></div></div><div class="sub">This month</div>
    ${bill(p + '1', 'Netflix', 'Due tomorrow', 799)}${bill(p + '2', 'Electricity', 'Due soon', 1240)}${bill(p + '3', 'Phone', '5 Dec', 349, true)}${bill(p + '4', 'Rent', '1 Dec', 12000, true)}`;
  const cat = (name, pct, amt, col) => `<div class="cat" style="--w:${pct}%;--c:${col}"><div><span>${name}</span><b>${inr(amt)}</b></div><i></i></div>`;
  const MASK = '••••  ••••  ••••  4832';
  const cards = `<div class="title">My cards</div><div class="bank"><span class="chip"></span><p class="no">${MASK}</p><div><span>RAHUL SHARMA</span><span>12/29</span></div></div>`;
  const SCREENS = {
    home: home(42580, 32420, row('Food', 'Today, 1:30 pm', 340) + PAST.slice(0, 3).join('')),
    activity: `<div class="title">Activity</div><div class="search">Search category or note</div><div class="seg"><span>All</span><span>Income</span><span>Expense</span></div><div class="sub">December</div>${row('Food', 'Today, 1:30 pm', 340)}${PAST.join('')}${row('Bills', '5 Dec', 349)}`,
    analytics: `<div class="title">Analytics</div><div class="duo"><div><small>Per day</small><strong>₹1,046</strong></div><div><small>Entries</small><strong>48</strong></div></div><div class="sub">Where your money goes</div>${cat('Rent', 37, 12000, 'var(--go)')}${cat('Food', 28, 9080, '#e88f6b')}${cat('Shopping', 17, 5500, '#8f79c9')}${cat('Travel', 11, 3560, '#5a9bd0')}${cat('Bills', 7, 2280, '#e0a916')}`,
    bills: bills('m'),
    cards: `${cards}<div class="sub">Android secure storage</div><p><small>Number and CVV stay on the phone, behind your fingerprint, face or PIN.</small></p><div class="key" style="margin-top:18px;background:var(--card)">Add card</div>`,
  };
  document.querySelectorAll('.mini').forEach((m) => { m.innerHTML = phone(SCREENS[m.dataset.screen]); });
  const byId = (id) => document.getElementById(id);

  /* ---------- hero: a bank message becomes an expense ---------- */
  const NEW = row('Food', 'masalacafe, now', 340);
  const fld = (a, b, c) => `<div class="fld"><small>${a}</small><b>${b}</b><u${c === 'Check' ? ' class="eye"' : ''}>${c}</u></div>`;
  stage(byId('film-hero'), {
    w: 1120, h: 600, smallH: 600, below: 640,
    html: `<div class="sms"><header><b>Your bank</b><span>now</span></header><p><mark>Rs.340.00</mark> debited from A/c XX1234 on <mark>12-12-26</mark> to VPA <mark>masalacafe@upi</mark>. Avl Bal Rs.18,204.50</p><div class="key share">Share to Thunder Wallet</div></div>
      ${phone(home(42920, 32080, PAST.join('')), `<div class="sheet"><h4>Review</h4>${fld('Expense', '₹340.00', 'Found')}${fld('Paid to', 'masalacafe@upi', 'Check')}${fld('Date', '12 Dec 2026', 'Found')}${fld('Category', 'Food', 'Suggested')}<div class="key main">Add expense</div></div>`)}${TOUCH}`,
    still(s) {
      s.on(s.$('.sheet')); s.$$('.fld').forEach((f) => s.on(f)); s.$$('mark').forEach((m) => s.on(m));
    },
    async loop(s) {
      const sheet = s.$('.sheet'), marks = s.$$('mark'), flds = s.$$('.fld'), b = s.$('.b'), sp = s.$('.sp'), rows = s.$('.rows');
      s.on(sheet, false); marks.forEach((m) => s.on(m, false)); b.textContent = inr(42920); sp.textContent = inr(32080); rows.innerHTML = PAST.join('');
      await s.wait(500); flds.forEach((f) => s.on(f, false)); await s.wait(700);
      await s.tap(s.$('.share')); await s.fly('Bank message', s.$('.share'), s.$('.phone'));
      s.on(sheet); await s.wait(500);
      for (const [f, m] of [[0, 0], [1, 2], [2, 1], [3, null]]) { if (m !== null) s.on(marks[m]); s.on(flds[f]); await s.wait(430); }
      await s.wait(1100); await s.tap(s.$('.key.main')); s.on(sheet, false); await s.wait(350);
      rows.innerHTML = NEW + PAST.join(''); s.on(rows.firstChild, true, 'new');
      await s.count(0, 340, 600, (v) => { b.textContent = inr(42920 - v); sp.textContent = inr(32080 + v); });
      await s.wait(2600);
    },
  });

  /* ---------- bills: a reminder, one tap, paid ---------- */
  stage(byId('film-bills'), {
    w: 520, h: 600, smallH: 540,
    html: phone(bills(), '<div class="push"><i class="logo"></i><span><b>Bill due tomorrow: Netflix</b><small>₹799 due on the 13th</small></span></div><div class="toast">Added to your expenses</div>') + TOUCH,
    async loop(s) {
      const pay = s.$('#b1 .pay'), sub = s.$('#b1 small'), un = s.$('.un'), pd = s.$('.pd');
      s.on(s.$('.push'), false); s.on(s.$('.toast'), false); s.on(pay, false, 'done'); pay.textContent = 'Pay'; sub.textContent = 'Due tomorrow · ₹799'; un.textContent = '₹2,039'; pd.textContent = '₹12,349';
      await s.wait(900); s.on(s.$('.push')); await s.wait(2100); s.on(s.$('.push'), false); await s.wait(500);
      await s.tap(pay); s.on(pay, true, 'done'); pay.textContent = 'Paid'; sub.textContent = 'Paid today · ₹799'; s.on(s.$('.toast'));
      await s.count(0, 799, 500, (v) => { un.textContent = inr(2039 - v); pd.textContent = inr(12349 + v); });
      await s.wait(2300); s.on(s.$('.toast'), false); await s.wait(900);
    },
  });

  /* ---------- plan: the what-if slider ---------- */
  stage(byId('film-plan'), {
    w: 560, h: 420, smallH: 420,
    html: `<div class="piece month"><div><b>Monthly budget</b><small class="left"></small></div><strong class="tot"></strong><div class="meter"><i></i></div></div>
      <div class="piece food"><div><b>What if: Food</b><strong class="amt"></strong></div><div class="slide"><i></i><span class="knob"></span></div></div>
      <div class="piece saved"><i class="logo"></i><div><small>You would have saved</small><strong class="got"></strong></div></div>${CURSOR}`,
    still(s) {
      s.set = (food) => {
        const spent = 32420 - (12000 - food), p = (food / 15000) * 100;
        s.$('.tot').textContent = inr(spent); s.$('.left').textContent = `${inr(40000 - spent)} left of ₹40,000`; s.$('.meter i').style.width = spent / 400 + '%';
        s.$('.amt').textContent = inr(food); s.$('.slide i').style.width = p + '%'; s.$('.knob').style.left = p + '%'; s.$('.got').textContent = inr(12000 - food);
      };
      s.set(9000);
    },
    async loop(s) {
      const c = s.$('.cursor'), knob = s.$('.knob');
      c.style.transition = ''; s.set(12000); s.move('.cursor', s.$('.saved'), 0.7, 0.4); await s.wait(1000);
      s.move('.cursor', knob, 0.5, 0.6); await s.wait(950); s.on(knob, true, 'press'); c.style.transition = 'none';
      await s.count(12000, 9000, 1500, (v) => { s.set(Math.round(v / 100) * 100); s.move('.cursor', knob, 0.5, 0.6); });
      s.on(knob, false, 'press'); await s.wait(2800);
    },
  });

  /* ---------- csv: from a laptop to the phone ---------- */
  const CSV = [['12/12/26', 'City Metro', '-60.00'], ['11/12/26', 'Fresh Mart', '-860.00'], ['10/12/26', 'Book Corner', '-450.00'], ['09/12/26', 'Refund', '+199.00']];
  const line = (n, sub, amt, warn) => `<div class="row${warn ? ' warn' : ''}"><span>${n}<small>${sub}</small></span><em${amt[0] === '+' ? ' class="in"' : ''}>${amt}</em></div>`;
  stage(byId('film-csv'), {
    w: 1120, h: 560, smallH: 620, below: 640,
    html: `<div class="mac"><div class="desk"><div class="win"><div class="top"><i></i><i></i><i></i><b>statement.csv</b></div><div class="cells"><span>Date</span><span>Description</span><span>Amount</span>${CSV.flat().map((c) => `<span>${c}</span>`).join('')}</div><div class="key main send">Copy to phone</div></div></div></div>
      ${phone(`<div class="title">Import CSV</div><div class="csv">${line('City Metro', '12 Dec', '-₹60')}${line('Fresh Mart', 'Possible duplicate', '-₹860', true)}${line('Book Corner', '10 Dec', '-₹450')}${line('Refund', '9 Dec', '+₹199')}<div class="key main go">Import 3</div></div>`, '<p class="wait">Choose a CSV file</p><div class="toast" style="--b:170px">3 transactions added</div>')}${CURSOR}${TOUCH}`,
    still(s) { s.on(s.$('.csv')); s.on(s.$('.wait'), true, 'off'); },
    async loop(s) {
      const csv = s.$('.csv'), w = s.$('.wait');
      s.on(csv, false); s.on(w, false, 'off'); s.on(s.$('.toast'), false); s.move('.cursor', s.$('.win'), 0.4, 0.62); await s.wait(1300);
      s.move('.cursor', s.$('.send'), 0.6, 0.6); await s.wait(950); await s.press(s.$('.send')); await s.fly('statement.csv', s.$('.send'), s.$('.phone'));
      s.on(w, true, 'off'); s.on(csv); await s.wait(2300); await s.tap(s.$('.go')); s.on(s.$('.toast')); await s.wait(2600);
    },
  });

  /* ---------- vault: hidden until the fingerprint matches ---------- */
  const PRINT = '<svg viewBox="0 0 24 24"><path d="M12 10a2 2 0 0 0-2 2c0 1-.1 2.500-.3 4M14 13.100c0 2.400 0 6.400-1 8.900M17.300 21c.1-.6.4-2.300.5-3M2 12a10 10 0 0 1 18-6M2 16h.01M21.800 16c.2-2 .1-5.400 0-6M5 19.500C5.500 18 6 15 6 12a6 6 0 0 1 .3-2M8.700 22c.2-.7.4-1.300.5-2M9 6.800a6 6 0 0 1 9 5.200v2"/></svg>';
  stage(byId('film-vault'), {
    w: 520, h: 600, smallH: 540,
    html: phone(`${cards}<div class="key show" style="margin-top:14px;background:var(--card)">Show number</div><div class="sub">Stored on this phone</div>${bill('v1', 'Online shopping', 'Card', 0).replace(/<small>.*?<\/small>/, '<small>Ends in 1207</small>').replace(/<b class="pay">.*?<\/b>/, '')}`, `<div class="lock"><b>Verify your identity</b><div class="print">${PRINT}</div><small>Touch the sensor to view card details</small></div>`) + TOUCH,
    async loop(s) {
      const no = s.$('.no'), key = s.$('.show'), lock = s.$('.lock');
      const show = (t, k) => { no.textContent = t; s.on(no, false, 'new'); void no.offsetWidth; s.on(no, true, 'new'); key.textContent = k; };
      s.on(lock, false); s.on(lock, false, 'ok'); show(MASK, 'Show number'); await s.wait(1300);
      await s.tap(key); s.on(lock); await s.wait(1000);
      s.move('.touch', s.$('.print')); s.on(s.$('.touch')); await s.wait(1000); s.on(lock, true, 'ok'); await s.wait(500); s.on(s.$('.touch'), false); await s.wait(200);
      s.on(lock, false); await s.wait(350); show('4000  1234  5678  4832', 'Hide number'); await s.wait(3000);
    },
  });

  /* ---------- the working reader ---------- */
  const box = byId('message'), out = byId('read'), picks = [...document.querySelectorAll('[data-pick]')];
  if (box && out && window.ThunderCapture) {
    const now = new Date(), two = (n) => String(n).padStart(2, '0');
    const today = `${two(now.getDate())}-${two(now.getMonth() + 1)}-${String(now.getFullYear()).slice(2)}`;
    const EXAMPLES = {
      sms: `Rs.340.00 debited from A/c XX1234 on ${today} to VPA masalacafe@upi. UPI Ref No 612345678901. Avl Bal Rs.18,204.50`,
      euro: `You spent 12,50 € at Harbour Bakery on ${today} with your card ending 4832.`,
      dollar: `Your card was charged $45.99 at Corner Books on ${today}.`,
      otp: '482913 is your OTP for a payment of Rs.2,499.00. Do not share it with anyone.',
    };
    const SIGN = { INR: '₹', EUR: '€', USD: 'US$', GBP: '£', CAD: 'C$', AUD: 'A$', CHF: 'CHF ' };
    const TAG = { high: 'Found', medium: 'Check', low: 'Check', ambiguous: 'Choose', missing: 'Missing' };
    const WHY = {
      otp: 'That is a one-time password, not a payment.', failed: 'That payment did not go through.', request: 'That is a request for money, not a payment.',
      upcoming: 'That payment has not happened yet.', reminder: 'That is a reminder, not a payment.', refund_pending: 'That refund has not arrived yet.', balance_only: 'That is only a balance.',
    };
    const CATS = ['Food', 'Travel', 'Shopping', 'Bills', 'Rent', 'Health', 'Entertainment', 'Groceries', 'Education', 'Fuel', 'Savings', 'Other'];
    const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; return n; };
    const money = (v, c) => (SIGN[c] || '') + v.toLocaleString(c === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const draw = (title, rows, hint) => {
      const dl = document.createElement('dl');
      rows.forEach(([k, v, tag]) => { const d = document.createElement('div'); d.append(node('dt', '', k), node('dd', '', v), node('dd', tag === 'Found' || tag === 'Suggested' ? 'tag' : 'tag eye', tag)); dl.append(d); });
      out.replaceChildren(node('p', 'verdict', title), ...(rows.length ? [dl] : []), ...(hint ? [node('p', 'hint', hint)] : []));
    };
    const read = () => {
      const text = box.value.trim();
      if (!text) return draw('Waiting for a message', [], 'Paste a bank SMS or card alert above.');
      const r = window.ThunderCapture.parse(text, { source: 'sms' }), f = r.fields;
      if (r.notTransaction) return draw('Not a payment', [], (WHY[r.notTransaction] || 'That does not look like a finished payment.') + ' Nothing would be added.');
      if (r.status === 'empty' || (f.amount.value == null && !f.amount.options.length && !f.type.value)) return draw('No payment found', [], 'The app would leave every field empty for you to fill in.');
      const choose = f.currency.confidence === 'ambiguous' && f.amount.value != null;
      const income = f.type.value === 'income', rows = [];
      rows.push(['Amount', f.amount.value != null ? (choose ? (f.currency.symbol || '') + money(f.amount.value) : money(f.amount.value, f.currency.value)) : f.amount.options.length ? f.amount.options.map((v) => money(v)).join(' or ') : 'Not found', TAG[f.amount.confidence]]);
      if (f.currency.confidence !== 'high') rows.push(['Currency', f.currency.value || (f.currency.options.length ? f.currency.options.join(', ') : 'Not stated'), TAG[f.currency.confidence]]);
      rows.push([income ? 'From' : 'Paid to', f.merchant.value || 'Not found', TAG[f.merchant.confidence]]);
      rows.push(['Date', f.date.value ? new Date(f.date.value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not found', TAG[f.date.confidence]]);
      const cat = f.type.value && window.ThunderCapture.suggest({ merchant: f.merchant.value, type: f.type.value, categories: CATS });
      if (cat) rows.push(['Category', cat.category, 'Suggested']);
      const hint = choose ? 'Several countries use that sign, so the app asks which one it was.' : f.balance != null ? `Balance of ${money(f.balance, f.currency.value)} seen and left out.` : 'You check every field before it is saved.';
      return draw(r.kind === 'refund' ? 'Refund found' : r.kind === 'transfer' ? 'Transfer found' : income ? 'Income found' : f.type.value ? 'Expense found' : 'You choose the type', rows, hint);
    };
    const mark = (name) => picks.forEach((p) => p.setAttribute('aria-pressed', String(p.dataset.pick === name)));
    picks.forEach((p) => p.addEventListener('click', () => { box.value = EXAMPLES[p.dataset.pick]; mark(p.dataset.pick); read(); }));
    let timer = 0;
    box.addEventListener('input', () => { mark(''); clearTimeout(timer); timer = setTimeout(read, 180); });
    byId('reader').addEventListener('submit', (e) => e.preventDefault());
    box.value = EXAMPLES.sms;
    read();
  }
})();
