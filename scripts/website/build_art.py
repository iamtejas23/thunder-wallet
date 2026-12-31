#!/usr/bin/env python3
"""Draw the website's pixel art into docs/assets/img/pixel/ (standard library only).

Usage (from the repository root):  python3 scripts/website/build_art.py

Four 300x168 landscapes of the same palm hills (day, dusk, stormy and calm night) and the
wallet logo. They are tiny indexed PNGs, enlarged in CSS with image-rendering:
pixelated. Run this only after changing the art; the PNGs are committed.
"""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'docs/assets/img/pixel'
BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]


def write_png(path, rows):
    """rows: lists of '#rrggbb' or None (transparent). Writes an indexed PNG."""
    pal = sorted({c for r in rows for c in r}, key=lambda c: (c is not None, c or ''))
    index = {c: i for i, c in enumerate(pal)}
    rgb = b''.join(bytes.fromhex((c or '#000000')[1:]) for c in pal)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
    raw = b''.join(b'\0' + bytes(index[c] for c in r) for r in rows)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', len(rows[0]), len(rows), 8, 3, 0, 0, 0))
    png += chunk(b'PLTE', rgb)
    if None in index:
        png += chunk(b'tRNS', b'\0')
    path.write_bytes(png + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def scene(sky, sun, sun_x, sun_y, far, mid, wood, near, ground, shade, cloud, clouds, stars=0, bolt=None, seed=7):
    W, H = 300, 168
    px = [[None] * W for _ in range(H)]
    state = [seed]

    def rnd():
        state[0] = state[0] * 16807 % 2147483647
        return (state[0] - 1) / 2147483646

    def dot(x, y, col, w=1, h=1):
        for j in range(int(y), int(y) + max(1, int(h))):
            for i in range(int(x), int(x) + max(1, int(w))):
                if 0 <= i < W and 0 <= j < H:
                    px[j][i] = col

    def dither(x, y):
        return (BAYER[y % 4 * 4 + x % 4] + .5) / 16

    for y in range(H):
        for x in range(W):
            t = min(y / 112, .999) * (len(sky) - 1)
            i = int(t)
            px[y][x] = sky[i + (1 if t - i > dither(x, y) else 0)]
    for _ in range(stars):
        dot(rnd() * W, rnd() * 70, '#ffffff')
    for y in range(-9, 10):
        for x in range(-9, 10):
            if x * x + y * y < 88:
                dot(sun_x + x, sun_y + y, sun)
    # Flat-bottomed clouds with a dithered underside.
    for cx, cy, size in clouds:
        for y in range(-size, 3):
            for x in range(-size * 4, size * 4 + 1):
                puff = max((r * r - (x - ox) ** 2 - (y * 1.5) ** 2) for ox, r in
                           ((0, size * 1.5), (-size * 1.7, size), (size * 1.8, size * 1.1), (size * 3, size * .6)))
                if puff > 0 and (y < 1 or dither(cx + x, cy + y) > .5):
                    dot(cx + x, cy + y, cloud)
    if bolt:
        x, y = bolt
        for dx, length in ((-1, 13), (1, 5), (-1, 17), (1, 6), (-1, 21)):
            for _ in range(length):
                dot(x, y, '#ffe28a', 2)
                y += 1
                x += dx * (.55 if dx < 0 else 1.6)

    def ridge(base, amp, f, ph):
        return lambda x: base - amp * (.6 * math.sin(x * f + ph) + .12 * math.sin(x * f * 2.7 + ph * 2))
    for fn, col in ((ridge(101, 15, .021, .4), far), (ridge(116, 8, .036, 2.6), mid)):
        for x in range(W):
            dot(x, fn(x) + rnd() * 1.2, col, 1, H)

    def palm(x, y, h, col):
        for i in range(h):
            dot(x + math.sin(i / h * 1.4) * h * .12, y - i, col, max(1, h // 18))
        tx = x + math.sin(1.4) * h * .12
        for d in (-1, 1):
            for u in (.15, .5, .9):
                for i in range(int(h * .36)):
                    dot(tx + d * i, y - h + i * i * u / (h * .3) - i * .35 * (1 - u), col, 2, 2 if h > 24 else 1)

    def bush(x, y, r, col):
        for j in range(-r, 1):
            w = int(math.sqrt(r * r - j * j) * 1.4)
            dot(x - w, y + j, col, w * 2 + 1)
    x = -4
    while x < W + 4:
        bush(int(x), 144, 4 + int(rnd() * 5), wood)
        if rnd() > .62:
            palm(int(x), 143, 16 + int(rnd() * 9), wood)
        x += 6 + rnd() * 7
    for x in range(W):
        y = int(139 - 7 * math.sin(x / W * math.pi) + 2 * math.sin(x * .05))
        dot(x, y, ground, 1, H)
        for k in range(y + 6, H):
            # Paddy terraces: dithered bands that follow the slope.
            if dither(x, k) < .55 * max(0, math.sin((k - y) * .55 + math.sin(x * .03))):
                px[k][x] = shade
    for x, y, h in ((13, 165, 52), (39, 168, 33), (262, 168, 36), (286, 166, 56)):
        bush(x, y + 3, h // 7, near)
        palm(x, y, h, near)
    return px


# The app logo (docs/assets/img/logo-mark.png, 240x223) traced as shapes in its own coordinates.
BOLT = [(105, 0), (180, 0), (134, 72), (189, 72), (58, 223), (100, 113), (55, 111)]


def inside(poly, x, y):
    hit = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def box(x, y, x1, y1, x2, y2, r):
    """Is the point in this rounded rectangle?"""
    dx, dy = max(x1 + r - x, 0, x - x2 + r), max(y1 + r - y, 0, y - y2 + r)
    return x1 <= x <= x2 and y1 <= y <= y2 and dx * dx + dy * dy <= r * r


def logo(width=40):
    """The wallet logo as pixel art: black wallet, gold bolt, teal card and clasp."""
    k = 240 / width

    def colour(x, y):
        if inside(BOLT, x, y):
            return '#ffd23f' if not inside(BOLT, x - k, y) else '#e89a00' if not inside(BOLT, x + k, y) else '#ffb90f'
        if (x - 190) ** 2 + (y - 122) ** 2 <= 17 ** 2:
            return '#1bb3a2'
        if box(x, y, 163, 88, 240, 153, 26):
            return '#3b3c46' if not box(x, y - k, 163, 88, 240, 153, 26) else '#2b2c34'
        if not box(x, y, 0, 0, 229, 223, 38):
            return None
        if inside(BOLT, x + k, y) or inside(BOLT, x - k, y):
            return '#0d0e12'
        if x > 120 and y < 56:
            return '#1bb3a2' if box(x, y, 120, 24, 212, 80, 16) else '#17181d'
        if y < 18:
            return '#17181d'
        if box(x, y, 157, 82, 246, 159, 30):
            return '#0d0e12'
        return '#3b3c46' if y < 18 + k or (x > 120 and y < 56 + k) else '#24252c'
    return [[colour((i + .5) * k, (j + .5) * k) for i in range(width)] for j in range(round(223 / k))]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    art = {
        'day': scene(['#3d9fd3', '#77c2e3', '#b1ddea', '#dcecdf', '#f8ebc8'], '#fffbe8', 279, 34, '#79aea5', '#4a8f73',
                     '#2a6b50', '#113f38', '#bfdc8d', '#93c473', '#f4fbfb', [(26, 25, 6), (262, 70, 5), (62, 74, 4)]),
        'dusk': scene(['#3b3a7c', '#7b5096', '#c56c8c', '#ef9c79', '#fbd293'], '#fff0b8', 206, 86, '#97618f', '#5d4380',
                      '#38295c', '#1b1537', '#cf9a9c', '#a87493', '#e08a8d', [(70, 50, 5), (250, 38, 6)], stars=18),
        'night': scene(['#0a1330', '#101f48', '#1b3163', '#2f4e84'], '#f3efd9', 62, 32, '#24406f', '#172c57', '#0f1f42',
                       '#070f26', '#3d6c86', '#2c5273', '#33477a', [(232, 26, 9), (150, 20, 6), (284, 44, 6)], stars=70, bolt=(236, 29)),
        # Behind the closing headline in dark mode: moon and clouds stay clear of the words, as in 'day'.
        'night-calm': scene(['#0a1330', '#101f48', '#1b3163', '#2f4e84'], '#f3efd9', 279, 34, '#24406f', '#172c57', '#0f1f42',
                            '#070f26', '#3d6c86', '#2c5273', '#33477a', [(26, 25, 6), (262, 70, 5), (62, 74, 4)], stars=45),
        'logo': logo(),
    }
    for name, rows in art.items():
        path = OUT / f'{name}.png'
        write_png(path, rows)
        print(f'{path.name}: {path.stat().st_size} bytes')


if __name__ == '__main__':
    main()
