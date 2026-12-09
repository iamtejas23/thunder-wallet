#!/usr/bin/env python3
"""Validate the built website in docs/. Standard library only.

Usage:  python3 scripts/website/validate_site.py
Checks: one H1, heading order, unique titles/descriptions, canonical URLs, no
noindex, Open Graph/X tags, JSON-LD syntax and allowed types, internal links
and #fragments, image paths and alt text, duplicate ids, sitemap URLs,
external resources, and phrases that would be inaccurate claims.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / 'docs'
SITE = 'https://thunder.cloudgrains.com/'
ALLOWED_TYPES = {'Organization', 'WebSite', 'WebPage', 'SoftwareApplication', 'BreadcrumbList',
                 'ListItem', 'Article', 'Offer', 'ImageObject'}
ALLOWED_EXTERNAL_HOSTS = {'github.com', 'docs.github.com', 'buymeacoffee.com'}
BANNED = [  # (regex, why)
    (r'3\.0\.0', 'stale version'), (r'en-IN|en_IN', 'en-IN locale'), (r'fonts\.googleapis|fonts\.gstatic', 'Google Fonts'),
    (r'FAQPage|SpeakableSpecification|countriesSupported|aggregateRating', 'unwanted schema'),
    (r'(?i)built like a bank|bank[- ]grade|military[- ]grade|unhackable|100% secure|completely secure', 'security overclaim'),
    (r'(?i)(?<!not )available on (the )?(google )?play|get it on google play|app store badge', 'store claim'),
    (r'(?i)(supports|with|offers) (automatic )?bank sync', 'bank sync claim'),
    (r'(?i)(automatic|real-time|live) (currency )?conversion|exchange rates? (are|is) (updated|fetched)', 'conversion claim'),
    (r'(?i)ios version (is )?available|download for iphone', 'iOS claim'),
    (r'noindex', 'noindex'), (r'(?i)testimonial|★★★★', 'fabricated social proof'),
]


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.imgs, self.heads, self.meta, self.ld = [], [], [], [], {}, []
        self.canonical, self.title, self._in_title, self._in_ld, self._buf = None, '', False, False, ''
        self.srcs = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'a' and 'href' in a:
            self.links.append(a['href'])
        if tag == 'img':
            self.imgs.append(a)
        if tag in ('img', 'source', 'script', 'link'):
            for k in ('src', 'srcset', 'href'):
                if k in a and not (tag == 'link' and a.get('rel') == 'canonical'):
                    if k == 'srcset':  # "url 1x, url 2x": check every candidate URL
                        self.srcs.extend(c.strip().split()[0] for c in a[k].split(',') if c.strip())
                    else:
                        self.srcs.append(a[k])
        if re.fullmatch(r'h[1-6]', tag):
            self.heads.append(int(tag[1]))
        if tag == 'meta':
            key = a.get('name') or a.get('property')
            if key:
                self.meta[key] = a.get('content', '')
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonical = a.get('href')
        if tag == 'title' and not self.title:
            self._in_title = True
        if tag == 'script' and a.get('type') == 'application/ld+json':
            self._in_ld, self._buf = True, ''

    def handle_endtag(self, tag):
        if tag == 'title':
            self._in_title = False
        if tag == 'script' and self._in_ld:
            self.ld.append(self._buf)
            self._in_ld = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._in_ld:
            self._buf += data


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


def main():
    errors, pages, titles, descs = [], {}, {}, {}
    files = sorted(DOCS.rglob('*.html'))
    for f in files:
        p = Page()
        text = f.read_text(encoding='utf-8')
        p.feed(text)
        pages[f] = p
    for f, p in pages.items():
        rel = f.relative_to(DOCS).as_posix()
        url = url_for(f)
        is404 = rel == '404.html'
        err = lambda m: errors.append(f'{rel}: {m}')
        text = f.read_text(encoding='utf-8')
        if p.heads.count(1) != 1:
            err(f'expected one h1, found {p.heads.count(1)}')
        for a, b in zip(p.heads, p.heads[1:]):
            if b > a + 1:
                err(f'heading jumps from h{a} to h{b}')
        dupes = {i for i in p.ids if p.ids.count(i) > 1}
        if dupes:
            err(f'duplicate ids {sorted(dupes)}')
        titles.setdefault(p.title.strip(), []).append(rel)
        d = p.meta.get('description', '')
        descs.setdefault(d, []).append(rel)
        if not (30 <= len(p.title) <= 70):
            err(f'title length {len(p.title)}')
        if not (70 <= len(d) <= 170):
            err(f'description length {len(d)}')
        if not is404:
            if p.canonical != url:
                err(f'canonical {p.canonical} != {url}')
            if p.meta.get('og:url') != url:
                err('og:url mismatch')
            for k in ('og:title', 'og:description', 'og:image', 'twitter:card', 'twitter:image', 'og:image:alt'):
                if not p.meta.get(k):
                    err(f'missing {k}')
            if not p.ld:
                err('no JSON-LD')
        for block in p.ld:
            try:
                data = json.loads(block)
            except json.JSONDecodeError as e:
                err(f'JSON-LD parse error {e}')
                continue
            bad = types_in(data, set()) - ALLOWED_TYPES
            if bad:
                err(f'unexpected schema types {bad}')
        for pat, why in BANNED:
            for m in re.finditer(pat, text):
                err(f'{why}: "{text[max(0, m.start()-40):m.end()+40]}"'.replace('\n', ' '))
        for img in p.imgs:
            if 'alt' not in img:
                err(f'img without alt: {img.get("src")}')
            if not (img.get('width') and img.get('height')):
                err(f'img without width/height: {img.get("src")}')
        # Links and assets
        base = url
        for href in p.links + p.srcs:
            if href.startswith(('mailto:', 'tel:')):
                continue
            full = urljoin(base, href)
            u = urlparse(full)
            if u.netloc and u.netloc != urlparse(SITE).netloc:
                if u.netloc not in ALLOWED_EXTERNAL_HOSTS:
                    err(f'external host {u.netloc}')
                if u.scheme != 'https':
                    err(f'non-https link {full}')
                continue
            target = DOCS / u.path.lstrip('/')
            if u.path.endswith('/') or u.path == '':
                target = target / 'index.html'
            if not target.exists():
                err(f'broken link {href}')
                continue
            if u.fragment:
                tp = pages.get(target)
                if tp is None or u.fragment not in tp.ids:
                    err(f'missing anchor {href}')
    for t, where in titles.items():
        if len(where) > 1:
            errors.append(f'duplicate title "{t}" in {where}')
    for d, where in descs.items():
        if len(where) > 1:
            errors.append(f'duplicate description in {where}')
    # Sitemap
    ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
    locs = [e.text for e in ET.parse(DOCS / 'sitemap.xml').getroot().findall('s:url/s:loc', ns)]
    canon = {url_for(f) for f in pages if f.name != '404.html'}
    if '#' in ''.join(locs):
        errors.append('sitemap contains fragments')
    if set(locs) != canon:
        errors.append(f'sitemap mismatch: missing {canon - set(locs)}, extra {set(locs) - canon}')
    robots = (DOCS / 'robots.txt').read_text()
    if 'Sitemap: https://thunder.cloudgrains.com/sitemap.xml' not in robots or re.search(r'Disallow:\s*/\s*$', robots, re.M):
        errors.append('robots.txt problem')
    man = json.loads((DOCS / 'site.webmanifest').read_text())
    for ic in man['icons']:
        if not (DOCS / ic['src'].lstrip('/')).exists():
            errors.append(f'manifest icon missing {ic["src"]}')
    print(f'checked {len(pages)} HTML files, {len(locs)} sitemap URLs')
    for e in errors:
        print('ERROR', e)
    print('OK' if not errors else f'{len(errors)} problem(s)')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
