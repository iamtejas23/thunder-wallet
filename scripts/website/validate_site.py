#!/usr/bin/env python3
"""Validate the built website in docs/ for SEO, links and content rules.

Usage:  python3 scripts/website/validate_site.py
        python3 scripts/website/validate_site.py --summary report.md   # also write a Markdown report

Standard library only: no network, no API keys, no third-party packages.

Per page:  one H1 that comes first, no skipped heading levels, no empty headings;
           title present, unique and at most 580px wide in Google's 20px Arial;
           meta description present, unique and 70-160 characters; meta robots
           indexable (the 404 page must be noindex); self-referencing canonical;
           Open Graph and X (Twitter) tags that match the title and description;
           JSON-LD that parses and uses only allowed types; images with alt and
           size; no duplicate ids; no generic link text ("click here", "read more")
           and no single link text used for two different destinations.
Links:     every internal link, asset and #fragment resolves; external hosts are
           on an allow-list and use HTTPS.
Site:      sitemap.xml is valid, lists exactly the built public pages (and every
           page in REQUIRED_PATHS, including the Donations page), with no
           duplicates or fragments; robots.txt names the sitemap and does not
           block any sitemap URL; every public page is linked from another page;
           the Donations page links to the donation provider.
Content:   phrases that would be inaccurate claims (see BANNED).

Problems are grouped by file. Under GitHub Actions each one is also emitted as
an error annotation. Exit status is 1 if any problem is found.
"""
import argparse
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / 'docs'
PAGES = Path(__file__).resolve().parent / 'pages'
SITE = 'https://thunder.cloudgrains.com/'
HOST = urlparse(SITE).netloc
DONATE_URL = 'https://buymeacoffee.com/tsmane8787t'

# Public pages that must always exist and be in the sitemap. Add new pages here.
REQUIRED_PATHS = ['', 'download/', 'features/', 'features/smart-expense-capture/', 'privacy/', 'guides/',
                  'tools/', 'donate/',
                  'guides/offline-expense-tracking/', 'guides/monthly-budget-planning/',
                  'guides/csv-expense-tracking/', 'guides/recurring-bill-management/']

TITLE_MAX_PX = 580          # Google truncates desktop titles at about 580-600px.
TITLE_MIN_CHARS = 25
DESC_MIN, DESC_MAX = 70, 160

ALLOWED_TYPES = {'Organization', 'WebSite', 'WebPage', 'SoftwareApplication', 'BreadcrumbList',
                 'ListItem', 'Article', 'Offer', 'ImageObject'}
ALLOWED_EXTERNAL_HOSTS = {'github.com', 'docs.github.com', 'buymeacoffee.com'}
GENERIC_LINK_TEXT = re.compile(r'(?i)^(click here|here|read more|learn more|more|this|this page|link|'
                               r'go|details|page|download page|see more)\.?$')
BANNED = [  # (regex, why)
    (r'3\.0\.0', 'stale version'), (r'en-IN|en_IN', 'en-IN locale'), (r'fonts\.googleapis|fonts\.gstatic', 'Google Fonts'),
    (r'FAQPage|SpeakableSpecification|countriesSupported|aggregateRating', 'unwanted schema'),
    (r'(?i)built like a bank|bank[- ]grade|military[- ]grade|unhackable|100% secure|completely secure', 'security overclaim'),
    (r'(?i)(?<!not )available on (the )?(google )?play|get it on google play|app store badge', 'store claim'),
    (r'(?i)(supports|with|offers) (automatic )?bank sync', 'bank sync claim'),
    (r'(?i)(automatic|real-time|live) (currency )?conversion|exchange rates? (are|is) (updated|fetched)', 'conversion claim'),
    (r'(?i)ios version (is )?available|download for iphone', 'iOS claim'),
    (r'(?i)testimonial|★★★★', 'fabricated social proof'),
]

# Advance widths of Arial Regular (units per em = 2048), taken from the metric-compatible
# Liberation Sans. Summing advances without kerning matches common SEO audit tools.
_CHARS = (' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`'
          'abcdefghijklmnopqrstuvwxyz{|}~–—’‘“”…·→é')
_WIDTHS = [569, 569, 727, 1139, 1139, 1821, 1366, 391, 682, 682, 797, 1196, 569, 682, 569, 569, 1139, 1139,
           1139, 1139, 1139, 1139, 1139, 1139, 1139, 1139, 569, 569, 1196, 1196, 1196, 1139, 2079, 1366, 1366,
           1479, 1479, 1366, 1251, 1593, 1479, 569, 1024, 1366, 1139, 1706, 1479, 1593, 1366, 1593, 1479, 1366,
           1251, 1479, 1366, 1933, 1366, 1366, 1251, 569, 569, 569, 961, 1139, 682, 1139, 1139, 1024, 1139,
           1139, 569, 1139, 1139, 455, 455, 1024, 455, 1706, 1139, 1139, 1139, 1139, 682, 1024, 569, 1139,
           1024, 1479, 1024, 1024, 1024, 684, 532, 684, 1196, 1139, 2048, 455, 455, 682, 682, 2048, 682, 2048,
           1139]
ARIAL = dict(zip(_CHARS, _WIDTHS))
assert len(_CHARS) == len(_WIDTHS)


def title_px(text, size=20):
    """Rendered width of text in Arial at `size` px. Unknown characters count as a wide 'W'."""
    return round(sum(ARIAL.get(c, 1933) for c in text) * size / 2048)


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.imgs, self.heads, self.meta, self.ld = [], [], [], [], {}, []
        self.canonical, self.title, self.srcs = None, '', []
        self._in_title = self._in_ld = False
        self._buf, self._head, self._anchor = '', None, None
        self._svg = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'svg':
            self._svg += 1
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'a' and 'href' in a:
            self._anchor = {'href': a['href'], 'text': '', 'label': a.get('aria-label', '')}
        if tag == 'img':
            self.imgs.append(a)
            if self._anchor is not None:
                self._anchor['text'] += ' ' + (a.get('alt') or '')
        if tag in ('img', 'source', 'script', 'link'):
            for k in ('src', 'srcset', 'href'):
                if k in a and not (tag == 'link' and a.get('rel') == 'canonical'):
                    if k == 'srcset':  # "url 1x, url 2x": check every candidate URL
                        self.srcs.extend(c.strip().split()[0] for c in a[k].split(',') if c.strip())
                    else:
                        self.srcs.append(a[k])
        if re.fullmatch(r'h[1-6]', tag):
            self._head = [int(tag[1]), '']
        if tag == 'meta':
            key = a.get('name') or a.get('property')
            if key:
                self.meta[key] = a.get('content', '')
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonical = a.get('href')
        if tag == 'title' and not self._svg and not self.title:
            self._in_title = True
        if tag == 'script' and a.get('type') == 'application/ld+json':
            self._in_ld, self._buf = True, ''

    def handle_endtag(self, tag):
        if tag == 'svg':
            self._svg = max(0, self._svg - 1)
        if tag == 'title':
            self._in_title = False
        if tag == 'script' and self._in_ld:
            self.ld.append(self._buf)
            self._in_ld = False
        if self._head and tag == f'h{self._head[0]}':
            self.heads.append((self._head[0], ' '.join(self._head[1].split())))
            self._head = None
        if tag == 'a' and self._anchor is not None:
            self._anchor['text'] = ' '.join(self._anchor['text'].split())
            self.links.append(self._anchor)
            self._anchor = None

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._in_ld:
            self._buf += data
        if self._head:
            self._head[1] += data
        if self._anchor is not None:
            self._anchor['text'] += data


def url_for(path):
    rel = path.relative_to(DOCS).as_posix()
    if rel == 'index.html':
        return SITE
    return SITE + rel[:-len('index.html')] if rel.endswith('/index.html') else SITE + rel


def types_in(node, out):
    if isinstance(node, dict):
        t = node.get('@type')
        for x in (t if isinstance(t, list) else [t]):
            if x:
                out.add(x)
        for v in node.values():
            types_in(v, out)
    elif isinstance(node, list):
        for v in node:
            types_in(v, out)
    return out


def source_paths():
    """Public page paths declared in scripts/website/pages (the intended pages)."""
    out = set()
    for f in PAGES.glob('*.html'):
        m = re.match(r'\s*<!--meta\s*(\{.*?\})\s*-->', f.read_text(encoding='utf-8'), re.S)
        if m:
            meta = json.loads(m.group(1))
            if meta.get('type') != '404':
                out.add(meta['path'])
    return out


def robots_blocks(robots, path):
    """True if a Disallow rule for `User-agent: *` blocks `path` (longest match wins over Allow)."""
    groups, agents, rules, in_rules = [], [], [], False
    for raw in robots.splitlines():
        line = raw.split('#', 1)[0].strip()
        if ':' not in line:
            continue
        key, val = (s.strip() for s in line.split(':', 1))
        key = key.lower()
        if key == 'user-agent':
            if in_rules:
                groups.append((agents, rules))
                agents, rules, in_rules = [], [], False
            agents.append(val)
        elif key in ('allow', 'disallow'):
            in_rules = True
            rules.append((key, val))
    groups.append((agents, rules))
    best = None
    for agents, rules in groups:
        if '*' not in agents:
            continue
        for key, val in rules:
            if val and path.startswith(val.rstrip('*').rstrip('$')):
                if best is None or len(val) > len(best[1]) or (len(val) == len(best[1]) and key == 'allow'):
                    best = (key, val)
    return bool(best and best[0] == 'disallow')


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--summary', help='write a Markdown summary to this file')
    args = ap.parse_args(argv)

    problems = defaultdict(list)          # file -> [message]
    rows, pages, titles, descs = [], {}, defaultdict(list), defaultdict(list)
    anchor_targets = defaultdict(set)     # link text -> {absolute URL}
    anchor_where = defaultdict(set)
    inbound = defaultdict(set)            # page URL -> {pages linking to it}

    for f in sorted(DOCS.rglob('*.html')):
        p = Page()
        p.feed(f.read_text(encoding='utf-8'))
        pages[f] = p

    for f, p in pages.items():
        rel = f.relative_to(DOCS).as_posix()
        url = url_for(f)
        is404 = rel == '404.html'
        text = f.read_text(encoding='utf-8')
        err = problems[rel].append
        title = p.title.strip()
        desc = p.meta.get('description', '').strip()
        px = title_px(title)

        # Title and description
        if not title:
            err('missing <title>')
        elif len(title) < TITLE_MIN_CHARS:
            err(f'title too short ({len(title)} chars): "{title}"')
        if px > TITLE_MAX_PX:
            err(f'title is {px}px wide, limit {TITLE_MAX_PX}px (Google will truncate it): "{title}"')
        if not desc:
            err('missing meta description')
        elif not (DESC_MIN <= len(desc) <= DESC_MAX):
            err(f'meta description is {len(desc)} chars, expected {DESC_MIN}-{DESC_MAX}')
        titles[title].append(rel)
        descs[desc].append(rel)

        # Headings
        levels = [h for h, _ in p.heads]
        if levels.count(1) != 1:
            err(f'expected exactly one h1, found {levels.count(1)}')
        elif levels[0] != 1:
            err(f'first heading is h{levels[0]} "{p.heads[0][1]}", expected the h1')
        for (a, _), (b, t) in zip(p.heads, p.heads[1:]):
            if b > a + 1:
                err(f'heading level skips from h{a} to h{b} at "{t}"')
        for h, t in p.heads:
            if not t:
                err(f'empty h{h}')

        # Indexing, canonical and social metadata
        robots = p.meta.get('robots', '')
        if is404:
            if 'noindex' not in robots:
                err('404 page must have <meta name="robots" content="noindex">')
        else:
            if 'noindex' in text:
                err('page is marked noindex')
            if 'index' not in robots:
                err('missing <meta name="robots" content="index, follow">')
            if p.canonical != url:
                err(f'canonical is {p.canonical}, expected {url}')
            if p.meta.get('og:url') != url:
                err(f'og:url is {p.meta.get("og:url")}, expected {url}')
            for k in ('og:type', 'og:site_name', 'og:image', 'og:image:alt', 'twitter:card', 'twitter:image'):
                if not p.meta.get(k):
                    err(f'missing <meta> {k}')
            for k, want in (('og:title', title), ('twitter:title', title),
                            ('og:description', desc), ('twitter:description', desc)):
                if p.meta.get(k, '').strip() != want:
                    err(f'{k} does not match the page {"title" if "title" in k else "description"}')
            for k in ('og:image', 'twitter:image'):
                if p.meta.get(k) and not p.meta[k].startswith(SITE):
                    err(f'{k} must be an absolute {SITE} URL')
            if not p.ld:
                err('no JSON-LD structured data')
        for block in p.ld:
            try:
                data = json.loads(block)
            except json.JSONDecodeError as e:
                err(f'JSON-LD parse error: {e}')
                continue
            bad = types_in(data, set()) - ALLOWED_TYPES
            if bad:
                err(f'unexpected schema.org types {sorted(bad)}')

        # Content rules
        for pat, why in BANNED:
            for m in re.finditer(pat, text):
                snippet = text[max(0, m.start() - 40):m.end() + 40].replace('\n', ' ')
                err(f'{why}: "{snippet}"')
        for img in p.imgs:
            if 'alt' not in img:
                err(f'img without alt: {img.get("src")}')
            if not (img.get('width') and img.get('height')):
                err(f'img without width/height: {img.get("src")}')
        dupes = sorted({i for i in p.ids if p.ids.count(i) > 1})
        if dupes:
            err(f'duplicate ids {dupes}')

        # Links and assets
        for a in p.links:
            label = a['text'] or a['label']
            if not label:
                err(f'link to {a["href"]} has no text or aria-label')
            elif GENERIC_LINK_TEXT.match(a['text'] or ''):
                err(f'generic link text "{a["text"]}" for {a["href"]}: describe the destination')
            if a['text'] and not a['href'].startswith('#'):
                target = urljoin(url, a['href']).split('#')[0]
                anchor_targets[a['text']].add(target)
                anchor_where[a['text']].add(rel)
                if urlparse(target).netloc == HOST and target != url:
                    inbound[target].add(rel)
        for href in [a['href'] for a in p.links] + p.srcs:
            if href.startswith(('mailto:', 'tel:')):
                continue
            full = urljoin(url, href)
            u = urlparse(full)
            if u.netloc and u.netloc != HOST:
                if u.netloc not in ALLOWED_EXTERNAL_HOSTS:
                    err(f'external host {u.netloc} is not on the allow-list')
                if u.scheme != 'https':
                    err(f'non-HTTPS link {full}')
                continue
            target = DOCS / u.path.lstrip('/')
            if u.path.endswith('/') or u.path == '':
                target = target / 'index.html'
            if not target.exists():
                err(f'broken internal link {href}')
                continue
            if u.fragment:
                tp = pages.get(target)
                if tp is None or u.fragment not in tp.ids:
                    err(f'missing anchor #{u.fragment} in {href}')
        rows.append((rel, title, px, len(desc), len(p.heads)))

    site = problems['(site)'].append
    for t, where in titles.items():
        if t and len(where) > 1:
            site(f'duplicate title "{t}" in {where}')
    for d, where in descs.items():
        if d and len(where) > 1:
            site(f'duplicate meta description in {where}')
    for t, targets in sorted(anchor_targets.items()):
        if len(targets) > 1:
            site(f'link text "{t}" points to {len(targets)} different URLs {sorted(targets)} '
                 f'on {sorted(anchor_where[t])}: give each destination its own descriptive text')

    # Sitemap
    canon = {url_for(f) for f in pages if f.name != '404.html'}
    try:
        ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
        entries = ET.parse(DOCS / 'sitemap.xml').getroot().findall('s:url', ns)
        locs = [(e.findtext('s:loc', '', ns) or '').strip() for e in entries]
        lastmods = [(e.findtext('s:lastmod', '', ns) or '').strip() for e in entries]
    except (ET.ParseError, FileNotFoundError) as e:
        site(f'sitemap.xml unreadable: {e}')
        locs, lastmods = [], []
    sm = problems['sitemap.xml'].append
    for loc in locs:
        if not loc.startswith(SITE):
            sm(f'URL is not on {SITE}: {loc}')
        if '#' in loc or '?' in loc:
            sm(f'URL has a fragment or query: {loc}')
    for loc in {x for x in locs if locs.count(x) > 1}:
        sm(f'duplicate URL {loc}')
    for loc, lm in zip(locs, lastmods):
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', lm):
            sm(f'missing or invalid <lastmod> for {loc}')
    if set(locs) != canon:
        sm(f'does not match the built pages: missing {sorted(canon - set(locs))}, extra {sorted(set(locs) - canon)}')
    for path in sorted(set(REQUIRED_PATHS) | source_paths()):
        if SITE + path not in locs:
            sm(f'required public page /{path} is not in the sitemap')
        if not (DOCS / path / 'index.html').exists():
            sm(f'required public page /{path} was not built')

    # robots.txt
    rb = problems['robots.txt'].append
    robots = (DOCS / 'robots.txt').read_text(encoding='utf-8')
    if not re.search(rf'(?im)^Sitemap:\s*{re.escape(SITE)}sitemap\.xml\s*$', robots):
        rb(f'missing "Sitemap: {SITE}sitemap.xml"')
    for loc in locs:
        if robots_blocks(robots, urlparse(loc).path or '/'):
            rb(f'blocks a sitemap URL: {loc}')

    # Discoverability: every public page is linked from some other page.
    for loc in sorted(canon):
        if loc != SITE and not inbound.get(loc):
            site(f'orphan page {loc}: no other page links to it')
    donate = DOCS / 'donate' / 'index.html'
    if donate in pages:
        if DONATE_URL not in [a['href'] for a in pages[donate].links]:
            problems['donate/index.html'].append(f'does not link to {DONATE_URL}')
        if 'index.html' not in inbound.get(SITE + 'donate/', set()):
            site('the homepage does not link to the Donations page /donate/')

    man = json.loads((DOCS / 'site.webmanifest').read_text(encoding='utf-8'))
    for ic in man['icons']:
        if not (DOCS / ic['src'].lstrip('/')).exists():
            site(f'manifest icon missing {ic["src"]}')

    # Report
    total = sum(len(v) for v in problems.values())
    gha = os.environ.get('GITHUB_ACTIONS') == 'true'
    print(f'Checked {len(pages)} HTML files and {len(locs)} sitemap URLs.\n')
    print(f'{"page":46} {"title px":>8} {"desc":>5} {"heads":>5}')
    for rel, title, px, dlen, nh in rows:
        flag = ' !' if problems.get(rel) else ''
        print(f'{rel:46} {px:>8} {dlen:>5} {nh:>5}{flag}')
    print()
    for where, msgs in sorted(problems.items()):
        if not msgs:
            continue
        print(f'{where}: {len(msgs)} problem(s)')
        for m in msgs:
            print(f'  - {m}')
            if gha:
                path = f'docs/{where}' if not where.startswith('(') else ''
                loc = f' file={path}' if path else ''
                msg = m.replace('%', '%25').replace('\r', '').replace('\n', ' ')
                print(f'::error{loc},title=SEO check::{msg}')
    print('OK: no SEO problems found' if not total else f'FAILED: {total} problem(s)')

    if args.summary:
        lines = ['## Website SEO check', '',
                 f'{"✅ No problems" if not total else f"❌ {total} problem(s)"} · '
                 f'{len(pages)} pages · {len(locs)} sitemap URLs', '',
                 '| Page | Title | Width | Description | Headings |', '|---|---|---:|---:|---:|']
        for rel, title, px, dlen, nh in rows:
            lines.append(f'| `{rel}` | {title.replace("|", "&#124;")} | {px}px | {dlen} | {nh} |')
        if total:
            lines += ['', '### Problems', '']
            for where, msgs in sorted(problems.items()):
                lines += [f'- **{where}**: {m}' for m in msgs]
        Path(args.summary).write_text('\n'.join(lines) + '\n', encoding='utf-8')
    return 1 if total else 0


if __name__ == '__main__':
    sys.exit(main())
