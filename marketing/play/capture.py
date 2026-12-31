#!/usr/bin/env python3
"""Take the Google Play screenshots from the real app on a throwaway emulator.

Runs only on GitHub Actions (.github/workflows/play-screenshots.yml):
    python3 marketing/play/capture.py app.apk output-folder

The app blocks screenshots (FLAG_SECURE) and that is not changed. The picture is
taken by the emulator program on the outside, not by anything inside Android.
"""
import re
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sample_data

PKG = 'com.tejas8787.thunderwallet'
DATA = f'/data/data/{PKG}'
BANK_SMS = 'Rs.340.00 debited from A/c XX1234 on 18-12-26 to SPICE KITCHEN via UPI. Ref 635200000000.'


def adb(*args, check=True):
    r = subprocess.run(['adb', *args], capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f'adb {" ".join(args)}: {r.stdout}{r.stderr}')
    return r.stdout.replace('\r', '')


def sh(command, check=True):
    return adb('shell', command, check=check)


def nodes():
    for _ in range(6):
        sh('uiautomator dump /sdcard/ui.xml', check=False)
        xml = sh('cat /sdcard/ui.xml', check=False)
        if '<hierarchy' in xml:
            return list(ET.fromstring(xml[xml.index('<hierarchy'):]).iter('node'))
        time.sleep(2)
    raise RuntimeError('could not read the screen')


def find(label, wait=30):
    """Centre of the element whose label or text starts with `label`."""
    end = time.time() + wait
    while True:
        seen = nodes()
        for exact in (True, False):
            for n in seen:
                for text in (n.get('content-desc', ''), n.get('text', '')):
                    if text == label or (not exact and text.startswith(label)):
                        x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', n.get('bounds')))
                        if x2 > x1 and y2 > y1:
                            return (x1 + x2) // 2, (y1 + y2) // 2
        if time.time() > end:
            labels = sorted({n.get('content-desc') or n.get('text') for n in seen} - {'', None})
            raise RuntimeError(f'"{label}" is not on the screen. Visible: {labels}')
        time.sleep(1)


def tap(label):
    x, y = find(label)
    sh(f'input tap {x} {y}')
    time.sleep(2)


def open_tab(label):
    # The tab bar is the lowest thing on the screen; other rows can share a tab's name.
    find(label)
    spots = [list(map(int, re.findall(r'-?\d+', n.get('bounds')))) for n in nodes() if n.get('content-desc') == label]
    x1, y1, x2, y2 = max(spots, key=lambda b: b[1])
    if y1 < 2100:
        raise RuntimeError(f'the {label} tab is not at the bottom of the screen')
    sh(f'input tap {(x1 + x2) // 2} {(y1 + y2) // 2}')
    time.sleep(2)


def scroll(pixels):
    # Slow drags, so the list stops where the finger stops.
    while pixels > 0:
        step = min(pixels, 1100)
        sh(f'input swipe 540 1700 540 {1700 - step} 1800')
        time.sleep(1)
        pixels -= step
    time.sleep(1)


def shoot(out, name):
    # The scroll bar and press effects need a moment to fade.
    time.sleep(2)
    with tempfile.TemporaryDirectory() as tmp:
        adb('emu', 'screenrecord', 'screenshot', tmp)
        files = []
        for _ in range(20):
            files = [f for f in Path(tmp).rglob('*.png') if f.stat().st_size]
            if files:
                break
            time.sleep(0.5)
        if not files:
            raise RuntimeError('the emulator did not save a picture')
        time.sleep(1)
        (out / f'{name}.png').write_bytes(files[0].read_bytes())
    print('saved', name, flush=True)


def start():
    sh(f'am force-stop {PKG}')
    sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    find('Add expense', wait=90)
    time.sleep(3)


def prepare(apk):
    adb('root')
    time.sleep(3)
    adb('wait-for-device')
    # Offline, at a fixed time, with a tidy status bar.
    sh('svc wifi disable; svc data disable', check=False)
    sh('settings put global auto_time 0; settings put global auto_time_zone 0')
    sh('setprop persist.sys.timezone Asia/Kolkata; cmd alarm set-timezone Asia/Kolkata', check=False)
    sh(f'date -u @{int(sample_data.NOW.timestamp())}')
    adb('install', '-r', apk)
    sh(f'pm grant {PKG} android.permission.POST_NOTIFICATIONS')

    # First launch creates the app's folders with the right owner; then swap in the sample wallet.
    sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    sh(f'for i in $(seq 40); do [ -f {DATA}/databases/RKStorage ] && break; sleep 1; done')
    time.sleep(3)
    sh(f'am force-stop {PKG}')
    with tempfile.TemporaryDirectory() as tmp:
        db = f'{tmp}/RKStorage'
        sample_data.write(db)
        sh(f'mkdir -p {DATA}/databases && rm -f {DATA}/databases/RKStorage*')
        adb('push', db, f'{DATA}/databases/RKStorage')
    sh(f'chown -R $(stat -c %u:%g {DATA}) {DATA}/databases && chmod 771 {DATA}/databases && chmod 660 {DATA}/databases/RKStorage')
    sh(f'restorecon -R {DATA}/databases')

    sh('settings put global sysui_demo_allowed 1')
    for extra in ('enter', 'clock -e hhmm 0941', 'battery -e level 100 -e plugged false', 'network -e wifi show -e level 4 -e fully true',
                  'network -e mobile hide', 'notifications -e visible false'):
        sh(f'am broadcast -a com.android.systemui.demo -e command {extra}')


def main(apk, out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    prepare(apk)
    start()
    shoot(out, 'home')

    open_tab('More')
    shoot(out, 'analytics')
    # Bring the category chart to the middle of the screen.
    for _ in range(12):
        try:
            _, y = find('All time', wait=0)
        except RuntimeError:
            y = 9999
        if y < 700:
            break
        scroll(1100 if y > 1700 else y - 500)
    shoot(out, 'categories')

    open_tab('Bills')
    find('Add bill')
    shoot(out, 'bills')
    open_tab('Activity')
    shoot(out, 'activity')
    open_tab('Cards')
    shoot(out, 'cards')

    # Share a made-up bank message into the app, as a user would from their SMS app.
    start()
    sh(f"am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '{BANK_SMS}' -n {PKG}/.MainActivity")
    find('Shared payment')
    tap('Food')
    shoot(out, 'capture')


if __name__ == '__main__':
    main(*sys.argv[1:3])
