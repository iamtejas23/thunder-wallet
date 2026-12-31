#!/usr/bin/env python3
"""Write scripts/website/release.json from the newest published GitHub release.

Used by the "Website publish" workflow, so the website always names the version
people can really download. Needs the GitHub CLI (gh) with a read-only token.
    python3 scripts/website/fetch_release.py
"""
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

REPO = 'iamtejas23/thunder-wallet'
OUT = Path(__file__).resolve().parent / 'release.json'
TAG = re.compile(r'v(\d+)\.(\d+)\.(\d+)')


def details(releases):
    """The newest published x.y.z release that has its APK, and the version before it."""
    found = []
    for r in releases:
        m = TAG.fullmatch(r['tag_name'])
        if m and not r['draft'] and not r['prerelease']:
            found.append((tuple(map(int, m.groups())), r))
    found.sort(key=lambda x: x[0], reverse=True)
    if not found:
        raise SystemExit('No published release was found.')
    release = found[0][1]
    version = release['tag_name'][1:]
    apk = [a for a in release['assets'] if a['name'] == f'thunder-wallet-v{version}.apk']
    if len(apk) != 1 or apk[0]['state'] != 'uploaded':
        raise SystemExit(f'Release v{version} has no finished APK.')
    date = datetime.fromisoformat(release['published_at'].replace('Z', '+00:00'))
    return {
        'version': version,
        'previous': found[1][1]['tag_name'][1:] if len(found) > 1 else '',
        'date': date.strftime('%Y-%m-%d'),
        'sha256': (apk[0].get('digest') or '').removeprefix('sha256:'),
        'size': f"{apk[0]['size'] / 1e6:.1f} MB",
    }


def main():
    raw = subprocess.run(['gh', 'api', f'repos/{REPO}/releases?per_page=30'], check=True, capture_output=True, text=True).stdout
    data = details(json.loads(raw))
    OUT.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(data))


if __name__ == '__main__':
    main()
