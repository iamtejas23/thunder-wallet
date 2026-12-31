#!/usr/bin/env python3
"""Build the static Thunder Wallet website into docs/ (served by GitHub Pages).

Usage (from the repository root):  python3 scripts/website/build_site.py

Page bodies live in scripts/website/pages/*.html. Each file starts with a
metadata comment:   <!--meta { ...json... } -->
"donate": false leaves the donation links and the support message off a page.
The builder adds the shared <head>, SEO tags, JSON-LD, header and footer, and
writes docs/<path>index.html. Only the Python standard library is used.

It also writes docs/assets/js/capture.js, the app's own payment reader (capture/*.js)
packed for the "try it" demo on the homepage. The pixel art is drawn by build_art.py.

Version details come from release.json and "What is new" from release-notes/. The
"Website publish" workflow refreshes them after each release; nothing needs editing here.
"""
import hashlib
import json
import re
import sys
from datetime import datetime
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = Path(__file__).resolve().parent / 'pages'
DOCS = ROOT / 'docs'
SITE = 'https://thunder.cloudgrains.com'
REPO = 'https://github.com/iamtejas23/thunder-wallet'



def load_release():
    """The release the site describes. fetch_release.py refreshes release.json when publishing."""
    r = json.loads((Path(__file__).resolve().parent / 'release.json').read_text(encoding='utf-8'))
    rules = {'version': r'\d+\.\d+\.\d+', 'previous': r'\d+\.\d+\.\d+', 'date': r'\d{4}-\d\d-\d\d',
             'sha256': r'[0-9a-f]{64}', 'size': r'\d+\.\d MB'}
    for key, rule in rules.items():
        if not re.fullmatch(rule, r.get(key, '')):
            raise SystemExit(f'release.json: {key} is not valid: {r.get(key)!r}')
    day = datetime.strptime(r['date'], '%Y-%m-%d')
    v = r['version']
    return {**{k: r[k] for k in rules},
            'date_human': f'{day.day} {day:%B %Y}',
            'apk_url': f'{REPO}/releases/download/v{v}/thunder-wallet-v{v}.apk',
            'release_url': f'{REPO}/releases/tag/v{v}',
            'cert_sha256': '9b8d9e6622c1d34613562a56f38b2158f62a3ff3d032b3e5ae3b06147ac9a324',
            'min_android': 'Android 10',
            'package': 'com.tejas8787.thunderwallet'}


def notes_html(version):
    """release-notes/<version>.md as HTML: '- ' lines, paragraphs and **bold** only."""
    path = ROOT / 'release-notes' / f'{version}.md'
    if not path.exists():
        return '<p>See the release notes on GitHub, linked below.</p>'
    out, items = [], []

    def flush():
        if items:
            out.append('<ul>\n' + '\n'.join(f'      <li>{i}</li>' for i in items) + '\n    </ul>')
            items.clear()
    for line in path.read_text(encoding='utf-8').splitlines():
        text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', escape(line.strip(), quote=False))
        if text.startswith('- '):
            items.append(text[2:])
        elif text:
            flush()
            out.append(f'<p>{text}</p>')
    flush()
    return '\n    '.join(out)


RELEASE = load_release()
LATEST_URL = f'{REPO}/releases/latest'
DONATE_URL = 'https://buymeacoffee.com/tsmane8787t'
# Optional support link. Opens the hosted Buy Me a Coffee page in a new tab; no tracking, no scripts.
DONATE_BTN = (f'<a class="btn btn-bmc" href="{DONATE_URL}" target="_blank" rel="noopener noreferrer" '
              'aria-label="Buy Me a Coffee: support Thunder Wallet (opens in a new tab)">'
              '<span class="btn-bmc-cup" aria-hidden="true">&#9749;</span> Buy Me a Coffee</a>')
KEYWORDS = ('Thunder Wallet, expense tracker, offline expense tracker, free expense tracker app, Android budget app, '
            'personal finance app, money manager, spending tracker, bill reminder, budget planner, '
            'privacy-first finance app, no ads, no account')
SEARCH_CONSOLE_TOKEN = 'EL7LhBf-fv5zMHBMOLp38OoUIS8XBA1Atx-Iv8m4waA'  # existing verification, keep
POSITIONING = ('Thunder Wallet is a free, offline-first personal finance and expense tracking app for '
               'Android. Track income and expenses, add payments from screenshots and bank SMS with Smart '
               'Expense Capture, manage budgets and recurring bills, explore spending '
               'analytics, export reports, and store card details in an on-device secure vault. No account, '
               'no cloud sync and no ads.')

ICONS = {
    'offline': '<path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 8.8M5 12.6a10 10 0 0 1 5.2-2.6M16.8 10.9A10 10 0 0 1 19 12.6M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>',
    'shield': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    'chart': '<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/>',
    'pie': '<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
    'file': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    'target': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    'card': '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    'lock': '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    'github': '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.9a3.4 3.4 0 0 0-.9-2.6c3.1-.4 6.4-1.5 6.4-7A5.4 5.4 0 0 0 20 4.8 5 5 0 0 0 19.9 1S18.7.6 16 2.5a13.4 13.4 0 0 0-7 0C6.3.6 5.1 1 5.1 1A5 5 0 0 0 5 4.8a5.4 5.4 0 0 0-1.5 3.7c0 5.5 3.3 6.6 6.4 7A3.4 3.4 0 0 0 9 18.1V22"/>',
    'wallet': '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><circle cx="16" cy="14" r="1.5"/>',
    'calendar': '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    'calc': '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h8"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    'moon': '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
    'eye': '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    'refresh': '<path d="M21 12a9 9 0 0 1-15.4 6.4L3 16M3 12a9 9 0 0 1 15.4-6.4L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
    'globe': '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
    'zap': '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    'settings': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    'utensils': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
    'briefcase': '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    'bag': '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    'receipt': '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11"/>',
    'tv': '<rect x="2" y="7" width="20" height="15" rx="2"/><path d="m17 2-5 5-5-5"/>',
    'fuel': '<path d="M3 22h12M4 9h10M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'checkcircle': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    'fingerprint': '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4M14 13.12c0 2.38 0 6.38-1 8.88M17.29 21.02c.12-.6.43-2.3.5-3.02M2 12a10 10 0 0 1 18-6M2 16h.01M21.8 16c.2-2 .131-5.354 0-6M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2M8.65 22c.21-.66.45-1.32.57-2M9 6.8a6 6 0 0 1 9 5.2v2"/>',
    'key': '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    'eyeoff': '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61M2 2l20 20"/>',
    'code': '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
    'database': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>',
    'package': '<path d="m7.5 4.27 9 5.15M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
    'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    'plus': '<path d="M5 12h14M12 5v14"/>',
    'minus': '<path d="M5 12h14"/>',
    'clipboard': '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
    'barchart': '<path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3"/>',
    'coffee': '<path d="M10 2v2M14 2v2M6 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>',
    'book': '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M6.5 17A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"/>',
}


def asset_version(rel):
    """Short content hash so browsers fetch changed CSS/JS after a deploy."""
    return hashlib.sha256((DOCS / rel).read_bytes()).hexdigest()[:10]


def icon(name):
    return ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
            f'{ICONS[name]}</svg>')


NAV = [('features/', 'Features', 'features'), ('privacy/', 'Privacy', 'privacy'),
       ('guides/', 'Guides', 'guides'), ('tools/', 'Tools', 'tools')]
GUIDES = [
    ('guides/offline-expense-tracking/', 'Offline expense tracking'),
    ('guides/monthly-budget-planning/', 'Monthly budget planning'),
    ('guides/csv-expense-tracking/', 'CSV expense tracking'),
    ('guides/recurring-bill-management/', 'Recurring bill management'),
]


GH_MARK = ('<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 '
           '12.02c0 4.42 2.87 8.18 6.84 9.5.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47'
           '-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11'
           '-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.56 9.56 0 0 1 12 6.84c.85 0 1.7.12 '
           '2.5.34 1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.94.36.31.68.92'
           '.68 1.86v2.75c0 .27.18.58.69.48A10.02 10.02 0 0 0 22 12.02C22 6.48 17.52 2 12 2z"/></svg>')


# Runs before the first paint, so a dark page never flashes white. site.js handles the switch.
THEME_JS = ("(function(d,t){try{t=localStorage.getItem('tw-theme')}catch(e){}"
            "if(t!='dark'&&t!='light')t=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';"
            "d.documentElement.setAttribute('data-theme',t);"
            "if(t=='dark')d.querySelector('meta[name=theme-color]').content='#111211'})(document)")


def theme_icon():
    return ''.join(icon(n).replace('<svg ', f'<svg class="{n}" ', 1) for n in ('moon', 'sun'))


def header(root, active, donate=True, download=True):
    links, mobile = [], []
    for href, label, key in NAV:
        cur = ' aria-current="page"' if key == active else ''
        links.append(f'<a href="{root}{href}"{cur}>{label}</a>')
        mobile.append(f'<a href="{root}{href}"{cur}>{label} <span class="arrow" aria-hidden="true">&rarr;</span></a>')
    cur = ' aria-current="page"' if active == 'download' else ''
    version = RELEASE['version']
    donate_icon = f'''    <a class="nav-icon" href="{DONATE_URL}" target="_blank" rel="noopener noreferrer" title="Buy Me a Coffee" aria-label="Buy Me a Coffee: support Thunder Wallet (opens in a new tab)">{icon('coffee')}</a>
''' if donate else ''
    donate_row = f'''  <a class="mm-bmc" href="{DONATE_URL}" target="_blank" rel="noopener noreferrer" aria-label="Buy Me a Coffee: support Thunder Wallet (opens in a new tab)"><span>{icon('coffee')}Buy Me a Coffee</span> <span class="arrow" aria-hidden="true">&nearr;</span></a>
''' if donate else ''
    download_btn = f'''    <a class="nav-dl" href="{root}download/" aria-label="Download v{version}"{cur}><span class="nav-dl-word">Download&nbsp;</span>v{version} <span aria-hidden="true">&nbsp;&darr;</span></a>
''' if download else ''
    download_row = f'''  <a class="mm-cta" href="{root}download/"{cur}>Download v{version} for Android</a>
''' if download else ''
    return f'''<a class="skip" href="#main">Skip to content</a>
<header class="site-nav" id="nav">
  <div class="nav-left">
    <a class="nav-brand" href="{root}"><span class="logo" aria-hidden="true"></span>Thunder Wallet</a>
    <nav class="nav-links" aria-label="Main">{"".join(links)}</nav>
  </div>
  <div class="nav-right">
{donate_icon}    <a class="nav-icon" href="{REPO}" rel="noopener" title="GitHub" aria-label="Thunder Wallet on GitHub">{GH_MARK}</a>
    <button class="nav-icon theme" type="button" aria-label="Switch to dark mode">{theme_icon()}</button>
{download_btn}    <button class="nav-burger" id="nav-burger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu"><span></span><span></span><span></span></button>
  </div>
</header>
<nav class="mobile-menu" id="mobile-menu" aria-label="Mobile">
  {"".join(mobile)}
  <a href="{REPO}" rel="noopener">Source code on GitHub <span class="arrow" aria-hidden="true">&rarr;</span></a>
{donate_row}  <button class="theme mm-theme" type="button"><span class="theme-word">Switch to dark mode</span>{theme_icon()}</button>
{download_row}</nav>'''


def footer(root, donate=True, download=True):
    guides = ''.join(f'<li><a href="{root}{h}">{t}</a></li>' for h, t in GUIDES)
    support = f'''        <div class="footer-support">
          <p class="footer-tagline">Thunder Wallet is free. Optional support helps us keep improving it.</p>
          {DONATE_BTN}
        </div>
''' if donate else ''
    # site.js shows its support message only on pages that have this link.
    donate_link = f'''            <li><a href="{root}donate/">Donate to Thunder Wallet</a></li>
''' if donate else ''
    download_link = f'''            <li><a href="{root}download/">Download and install guide</a></li>
''' if download else ''
    releases_link = f'''            <li><a href="{REPO}/releases" rel="noopener">All release notes</a></li>
''' if download else ''
    return f'''<footer class="site-footer">
    <div class="footer-top">
      <div class="footer-brand">
        <a class="nav-brand" href="{root}"><span class="logo" aria-hidden="true"></span>Thunder Wallet</a>
        <p class="footer-tagline">Free, offline-first expense tracker for Android. No account, no cloud sync and no ads.</p>
        <p class="footer-tagline">Thunder Wallet is a personal finance app. It is not a cryptocurrency or Lightning wallet.</p>
{support}      </div>
      <div class="footer-cols">
        <div class="footer-col">
          <p class="footer-col-h">Product</p>
          <ul>
            <li><a href="{root}features/">All app features</a></li>
            <li><a href="{root}features/smart-expense-capture/">Smart Expense Capture</a></li>
{download_link}            <li><a href="{root}privacy/">Privacy policy</a></li>
            <li><a href="{root}tools/">Free budget calculators</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <p class="footer-col-h">Guides</p>
          <ul>{guides}</ul>
        </div>
        <div class="footer-col">
          <p class="footer-col-h">Project</p>
          <ul>
            <li><a href="{REPO}" rel="noopener">Source code on GitHub</a></li>
{releases_link}            <li><a href="{REPO}/issues" rel="noopener">Report a problem</a></li>
{donate_link}          </ul>
        </div>
      </div>
    </div>
    <div class="footer-bottom">
      <p class="footer-copy">&copy; 2026 Thunder Wallet &middot; Current version <span class="ver">v{RELEASE['version']}</span> ({RELEASE['date_human']})</p>
      <p class="footer-made">The calculators and guides on this site are general information, not financial advice.</p>
    </div>
</footer>'''


def jsonld(meta, url):
    org = {'@type': 'Organization', '@id': f'{SITE}/#organization', 'name': 'Thunder Wallet',
           'url': f'{SITE}/', 'logo': {'@type': 'ImageObject', 'url': f'{SITE}/assets/img/icon-512.png',
                                       'width': 512, 'height': 512},
           'sameAs': [REPO]}
    website = {'@type': 'WebSite', '@id': f'{SITE}/#website', 'url': f'{SITE}/', 'name': 'Thunder Wallet',
               'description': 'Free, offline-first expense tracker for Android.', 'inLanguage': 'en',
               'publisher': {'@id': f'{SITE}/#organization'}}
    page = {'@type': 'WebPage', '@id': f'{url}#webpage', 'url': url, 'name': meta['title'],
            'description': meta['description'], 'inLanguage': 'en',
            'isPartOf': {'@id': f'{SITE}/#website'},
            'primaryImageOfPage': {'@type': 'ImageObject', 'url': f'{SITE}/assets/img/og-image.png',
                                   'width': 1200, 'height': 630}}
    graph = [org, website, page]
    if meta.get('crumbs') is not None:
        items = [{'@type': 'ListItem', 'position': 1, 'name': 'Home', 'item': f'{SITE}/'}]
        for i, (name, path) in enumerate(meta['crumbs'], start=2):
            items.append({'@type': 'ListItem', 'position': i, 'name': name, 'item': f'{SITE}/{path}'})
        graph.append({'@type': 'BreadcrumbList', '@id': f'{url}#breadcrumb', 'itemListElement': items})
        page['breadcrumb'] = {'@id': f'{url}#breadcrumb'}
    if meta.get('software'):
        app = {'@type': 'SoftwareApplication', '@id': f'{SITE}/#app', 'name': 'Thunder Wallet',
               'description': POSITIONING, 'applicationCategory': 'FinanceApplication',
               'operatingSystem': f"{RELEASE['min_android']} or later",
               'softwareVersion': RELEASE['version'], 'downloadUrl': RELEASE['apk_url'],
               'installUrl': f'{SITE}/download/', 'fileSize': RELEASE['size'],
               'releaseNotes': RELEASE['release_url'], 'isAccessibleForFree': True,
               'featureList': ['Offline expense and income tracking', 'Smart Expense Capture from payment '
                               'screenshots and bank SMS, read on the device',
                               'Amounts in INR, USD, EUR, GBP, CAD, AUD and CHF, shown without conversion',
                               'Budgets, savings goals and recurring bills', 'Spending analytics',
                               'CSV import and export, PDF reports', 'On-device card vault'],
               'image': f'{SITE}/assets/img/icon-512.png', 'url': f'{SITE}/',
               'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'EUR'},
               'publisher': {'@id': f'{SITE}/#organization'}}
        graph.append(app)
        page['about'] = {'@id': f'{SITE}/#app'}
    if meta.get('type') == 'article':
        art = {'@type': 'Article', '@id': f'{url}#article', 'headline': meta['h1'],
               'description': meta['description'], 'datePublished': meta['published'],
               'dateModified': meta.get('modified', meta['published']), 'inLanguage': 'en',
               'image': f'{SITE}/assets/img/og-image.png', 'mainEntityOfPage': {'@id': f'{url}#webpage'},
               'author': {'@id': f'{SITE}/#organization'}, 'publisher': {'@id': f'{SITE}/#organization'}}
        graph.append(art)
    return json.dumps({'@context': 'https://schema.org', '@graph': graph}, indent=1, ensure_ascii=False)


def crumbs_html(meta, root):
    if not meta.get('crumbs'):
        return ''
    parts = [f'<li><a href="{root}">Home</a></li>']
    for i, (name, path) in enumerate(meta['crumbs']):
        if i == len(meta['crumbs']) - 1:
            parts.append(f'<li aria-current="page">{escape(name)}</li>')
        else:
            parts.append(f'<li><a href="{root}{path}">{escape(name)}</a></li>')
    return f'<nav class="crumbs" aria-label="Breadcrumb"><ol>{"".join(parts)}</ol></nav>'


def render(src):
    m = re.match(r'\s*<!--meta\s*(\{.*?\})\s*-->\s*', src, re.S)
    if not m:
        raise SystemExit('missing metadata comment')
    meta = json.loads(m.group(1).replace('{{version}}', RELEASE['version']))
    if '{{whats_new}}' in src:  # this page changes with every release
        meta['modified'] = max(meta.get('modified', ''), RELEASE['date'])
    body = src[m.end():]
    path = meta['path']
    is404 = meta.get('type') == '404'
    root = '/' if is404 else ('../' * path.count('/') or './')
    url = f'{SITE}/{path}'

    def sub(mm):
        key = mm.group(1)
        if key == 'root':
            return root
        if key == 'latest':
            return LATEST_URL
        if key == 'repo':
            return REPO
        if key == 'donate':
            return DONATE_BTN
        if key == 'positioning':
            return POSITIONING
        if key == 'crumbs':
            return crumbs_html(meta, root)
        if key == 'whats_new':
            return notes_html(RELEASE['version'])
        if key.startswith('icon:'):
            return icon(key[5:])
        if key in RELEASE:
            return RELEASE[key]
        raise SystemExit(f'unknown placeholder {key} in {path}')
    body = re.sub(r'\{\{([a-z0-9_:]+)\}\}', sub, body)

    title, desc = escape(meta['title']), escape(meta['description'])
    keywords = escape(meta.get('keywords', KEYWORDS))
    og_type = 'article' if meta.get('type') == 'article' else 'website'
    canonical = '' if is404 else f'<link rel="canonical" href="{url}">\n'
    # The 404 page is served with HTTP 404 and must never be indexed; every real page is indexable.
    robots = 'noindex, follow' if is404 else 'index, follow, max-image-preview:large'
    og_url = '' if is404 else f'<meta property="og:url" content="{url}">\n'
    verify = (f'<meta name="google-site-verification" content="{SEARCH_CONSOLE_TOKEN}">\n'
              if path == '' else '')
    article_meta = ''
    if og_type == 'article':
        article_meta = (f'<meta property="article:published_time" content="{meta["published"]}">\n'
                        f'<meta property="article:modified_time" content="{meta.get("modified", meta["published"])}">\n')
    ld = '' if is404 else f'<script type="application/ld+json">\n{jsonld(meta, url)}\n</script>\n'
    extra_js = ''.join(f'<script src="{root}assets/js/{s}?v={asset_version("assets/js/" + s)}" defer></script>\n'
                       for s in meta.get('scripts', []))
    extra_css = ''.join(f'<link rel="stylesheet" href="{root}assets/css/{s}?v={asset_version("assets/css/" + s)}">\n'
                        for s in meta.get('styles', []))
    og_img = f'{SITE}/assets/img/og-image.png'
    body_class = ' class="home"' if path == '' else ''
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<script>document.documentElement.classList.add('js')</script>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="keywords" content="{keywords}">
{canonical}<meta name="robots" content="{robots}">
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light dark">
<script>{THEME_JS}</script>
{verify}<link rel="icon" href="{root}assets/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="{root}assets/img/apple-touch-icon.png">
<link rel="manifest" href="{root}site.webmanifest">
<link rel="preload" href="{root}assets/fonts/dm-sans-600.woff" as="font" type="font/woff" crossorigin>
<link rel="preload" href="{root}assets/fonts/dm-sans-400.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="{root}assets/css/site.css?v={asset_version('assets/css/site.css')}">
{extra_css}<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="Thunder Wallet">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
{og_url}<meta property="og:image" content="{og_img}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Thunder Wallet logo with the text: free, offline-first expense tracker for Android">
<meta property="og:locale" content="en_GB">
{article_meta}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{og_img}">
<meta name="twitter:image:alt" content="Thunder Wallet logo with the text: free, offline-first expense tracker for Android">
{ld}<script src="{root}assets/js/site.js?v={asset_version('assets/js/site.js')}" defer></script>
{extra_js}</head>
<body{body_class}>
{header(root, meta.get('nav'), meta.get('donate', True), meta.get('download', True))}
<main id="main">
{body.strip()}
</main>
{footer(root, meta.get('donate', True), meta.get('download', True))}
</body>
</html>
''', meta


def build_capture_js():
    """Pack the app's payment reader for the browser, so the homepage demo behaves like the app."""
    parts = []
    for name in ('currency', 'parseTransaction', 'duplicates', 'categorySuggest'):
        src = (ROOT / 'capture' / f'{name}.js').read_text(encoding='utf-8')
        src = re.sub(r'^import\b.*?;\n', '', src, flags=re.S | re.M)
        src = re.sub(r'^export (?=(async )?(const|function)\b)', '', src, flags=re.M)
        src = re.sub(r'^ *//.*\n', '', src, flags=re.M)
        src = re.sub(r'^/\*\*.*?\*/\n', '', src, flags=re.S | re.M)
        parts.append(re.sub(r'\n{2,}', '\n', src).strip())
    (DOCS / 'assets/js/capture.js').write_text(
        '/* Generated by scripts/website/build_site.py from capture/*.js: the reader used in the app. Do not edit. */\n'
        '(function () {\n\'use strict\';\n' + '\n'.join(parts)
        + '\nwindow.ThunderCapture = { parse: parseTransaction, suggest: suggestCategory };\n})();\n', encoding='utf-8')


def main():
    build_capture_js()
    built = []
    for f in sorted(PAGES.glob('*.html')):
        html, meta = render(f.read_text(encoding='utf-8'))
        out = DOCS / '404.html' if meta.get('type') == '404' else DOCS / meta['path'] / 'index.html'
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding='utf-8')
        built.append((meta, out))
        print(f'built {out.relative_to(ROOT)}')
    # Sitemap: real canonical URLs only, no fragments, no 404 page.
    urls = []
    for meta, _ in built:
        if meta.get('type') == '404':
            continue
        lastmod = meta.get('modified', meta.get('published', RELEASE['date']))
        urls.append(f'  <url>\n    <loc>{SITE}/{meta["path"]}</loc>\n    <lastmod>{lastmod}</lastmod>\n  </url>')
    urls.sort(key=lambda u: (u.count('/'), u))
    (DOCS / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                                      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                      + '\n'.join(urls) + '\n</urlset>\n', encoding='utf-8')
    print(f'built docs/sitemap.xml ({len(urls)} URLs)')


if __name__ == '__main__':
    sys.exit(main())
