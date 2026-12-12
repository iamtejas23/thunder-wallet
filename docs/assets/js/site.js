/* Thunder Wallet website: navigation, scroll progress and the hero load moment.
 * No tracking, no third-party requests. The app version is written into the
 * page at build time, so this script never calls the GitHub API. */
(function () {
  'use strict';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Scroll progress bar and nav background */
  var nav = document.getElementById('nav');
  var bar = document.getElementById('scroll-progress');
  var ticking = false;
  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    var h = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.width = (h > 0 ? Math.min(100, (y / h) * 100) : 0) + '%';
    if (nav) nav.classList.toggle('scrolled', y > 12);
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); }
  }, { passive: true });
  // No measurement at start-up: reading scroll position here would force an early layout.
  // Restored scroll positions and #links fire a scroll event, which updates the bar.

  /* Mobile menu */
  var burger = document.getElementById('nav-burger');
  var menu = document.getElementById('mobile-menu');
  function setMenu(open, restoreFocus) {
    if (!burger || !menu) return;
    menu.classList.toggle('open', open);
    burger.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (!open && restoreFocus) burger.focus();
  }
  if (burger && menu) {
    burger.addEventListener('click', function () { setMenu(!menu.classList.contains('open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('open')) setMenu(false, true);
    });
    // Close the menu when the layout switches to desktop (no layout reads needed).
    var desktop = window.matchMedia('(min-width: 901px)');
    var onDesktop = function (e) { if (e.matches && menu.classList.contains('open')) setMenu(false); };
    if (desktop.addEventListener) desktop.addEventListener('change', onDesktop);
    else if (desktop.addListener) desktop.addListener(onDesktop);
  }

  /* Count-up for the hero mockup balance: part of the single page-load moment. */
  function countUp(el, target, opts) {
    opts = opts || {};
    var prefix = opts.prefix || '';
    var fmt = function (n) { return prefix + Math.round(n).toLocaleString(opts.locale || 'en-GB'); };
    if (reduceMotion) { el.textContent = fmt(target); return; }
    var dur = opts.duration || 1400;
    var t0 = null;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(target * eased);
      if (p < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  }

  /* Hero mockup: balance counter and health indicator */
  var balance = document.getElementById('hero-balance');
  if (balance) {
    var target = parseFloat(balance.getAttribute('data-value'));
    if (isFinite(target)) countUp(balance, target, { duration: 1600, prefix: balance.getAttribute('data-prefix') || '' });
  }
  var health = document.getElementById('hero-health-bar');
  if (health) {
    var w = health.getAttribute('data-width') || '0%';
    if (reduceMotion) health.style.width = w;
    else window.setTimeout(function () { health.style.width = w; }, 650);
  }

  /* Phone tilt on fine pointers */
  var wrap = document.getElementById('phone-wrap');
  var tilt = document.getElementById('phone-tilt');
  if (wrap && tilt && !reduceMotion && window.matchMedia('(pointer: fine)').matches) {
    wrap.addEventListener('mousemove', function (e) {
      var r = wrap.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      tilt.style.transform = 'rotateY(' + (x * 9).toFixed(2) + 'deg) rotateX(' + (-y * 7).toFixed(2) + 'deg)';
    });
    wrap.addEventListener('mouseleave', function () { tilt.style.transform = ''; });
  }

  /* Support message: a small, dismissible card asking for support.
   * Rules, so it never becomes a repeated interruption:
   * - never on the donate page or the 404 page, never on a visitor's first page view;
   * - only after real engagement (scrolled 40% of the page, or 25 seconds on it);
   * - once shown, not again for 7 days; closed: 30 days; support link used: 90 days;
   * - if local storage is unavailable it is never shown, because the limits could not be kept.
   * It is a plain card in the corner: no overlay, and it never takes keyboard focus. Only
   * timestamps and a page-view count are stored, on this device. */
  (function supportNudge() {
    var KEY = 'tw-support-nudge', DAY = 864e5;
    var store;
    try { store = window.localStorage; store.setItem(KEY + '-t', '1'); store.removeItem(KEY + '-t'); } catch (e) { return; }
    if (/\/donate\/?$/.test(location.pathname)) return;
    if (document.querySelector('meta[name="robots"][content^="noindex"]')) return;
    var donate = document.querySelector('.site-footer a[href$="donate/"]');
    if (!donate) return;

    var st = {};
    try { st = JSON.parse(store.getItem(KEY)) || {}; } catch (e) { st = {}; }
    function save() { try { store.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage full: ignore */ } }
    function snooze(days) { st.until = Date.now() + days * DAY; save(); }
    st.views = (st.views || 0) + 1;
    save();
    if (st.views < 2 || (st.until || 0) > Date.now()) return;

    var shown = false, timer = 0;
    function trigger() {
      if (shown) return;
      if (menu && menu.classList.contains('open')) return;
      shown = true;
      window.removeEventListener('scroll', onScrollNudge);
      window.clearTimeout(timer);
      show();
    }
    function onScrollNudge() {
      var y = window.scrollY || document.documentElement.scrollTop;
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0 && y / h >= 0.4) trigger();
    }
    window.addEventListener('scroll', onScrollNudge, { passive: true });
    timer = window.setTimeout(trigger, 25000);

    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    }
    function svgIcon(paths) {
      var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      paths.forEach(function (d) { var p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.appendChild(p); });
      return svg;
    }

    function show() {
      snooze(7);  // shown counts as seen, even if the visitor ignores it
      var box = el('aside', 'nudge');
      box.setAttribute('aria-labelledby', 'nudge-title');
      var icon = el('span', 'nudge-icon');
      icon.appendChild(svgIcon(['M10 2v2M14 2v2M6 2v2', 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1']));
      var body = el('div', 'nudge-body');
      var title = el('p', 'nudge-title', 'Enjoying Thunder Wallet?');
      title.id = 'nudge-title';
      var text = el('p', 'nudge-text', 'Help us bring it to the Google Play Store. Your support makes this possible!');
      var actions = el('div', 'nudge-actions');
      var cta = el('a', 'btn btn-bmc nudge-cta', 'Support Thunder Wallet');
      cta.href = donate.getAttribute('href');
      var later = el('button', 'nudge-later', 'Not now');
      later.type = 'button';
      var close = el('button', 'nudge-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close support message');
      close.appendChild(svgIcon(['M18 6 6 18', 'm6 6 12 12']));
      actions.appendChild(cta); actions.appendChild(later);
      body.appendChild(title); body.appendChild(text); body.appendChild(actions);
      box.appendChild(icon); box.appendChild(body); box.appendChild(close);

      function dismiss(days) {
        snooze(days);
        var hadFocus = box.contains(document.activeElement);
        box.remove();
        if (hadFocus) { var m = document.getElementById('main'); if (m) { m.setAttribute('tabindex', '-1'); m.focus({ preventScroll: true }); } }
      }
      close.addEventListener('click', function () { dismiss(30); });
      later.addEventListener('click', function () { dismiss(30); });
      cta.addEventListener('click', function () { snooze(90); });
      box.addEventListener('keydown', function (e) { if (e.key === 'Escape') dismiss(30); });

      // Insert empty, then fill, so screen readers announce it once as a polite status.
      var live = el('div', 'sr-only');
      live.setAttribute('role', 'status');
      document.body.appendChild(box);
      document.body.appendChild(live);
      window.setTimeout(function () { live.textContent = 'Enjoying Thunder Wallet? A support message has appeared at the end of the page.'; }, 400);
    }
  })();
})();
