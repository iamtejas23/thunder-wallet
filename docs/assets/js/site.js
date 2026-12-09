/* Thunder Wallet website: navigation, scroll effects and small animations.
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

  /* Scroll reveal */
  var revealEls = document.querySelectorAll('.reveal, .stagger');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  }

  /* Count-up numbers (illustrative values and site statistics) */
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

  /* Statistics */
  var stats = document.getElementById('stats');
  if (stats) {
    var nums = stats.querySelectorAll('[data-count]');
    var run = function () {
      nums.forEach(function (el) { countUp(el, parseFloat(el.getAttribute('data-count')), { duration: 1300 }); });
    };
    if (reduceMotion || !('IntersectionObserver' in window)) run();
    else {
      var so = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { run(); so.disconnect(); }
      }, { threshold: 0.4 });
      so.observe(stats);
    }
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
})();
