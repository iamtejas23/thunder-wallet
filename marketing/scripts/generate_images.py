#!/usr/bin/env python3
"""Generate website and marketing images from existing Thunder Wallet brand assets.

Run from the repository root:  python3 marketing/scripts/generate_images.py
Inputs : assets/icon.png, assets/splash-mark.png, DM Sans fonts in node_modules
Outputs: docs/assets/img/*  and  marketing/social/*
No app UI is drawn here: only the logo, brand colours and text.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
IMG = ROOT / 'docs/assets/img'
SOCIAL = ROOT / 'marketing/social'
FONTS = ROOT / 'node_modules/@expo-google-fonts/dm-sans'
BG = (7, 8, 15)
GOLD = (245, 166, 35)
GOLD_SOFT = (253, 200, 22)
IVORY = (240, 244, 255)
MUTED = (160, 168, 190)

IMG.mkdir(parents=True, exist_ok=True)
SOCIAL.mkdir(parents=True, exist_ok=True)
icon = Image.open(ROOT / 'assets/icon.png').convert('RGB')
mark = Image.open(ROOT / 'assets/splash-mark.png').convert('RGBA')


def font(weight, size):
    return ImageFont.truetype(str(FONTS / f'{weight}/DMSans_{weight}.ttf'), size)


# Icons (the 1.9 MB docs/icon.png is kept for old links but no longer referenced).
for size, name in [(512, 'icon-512.png'), (192, 'icon-192.png'), (180, 'apple-touch-icon.png'), (32, 'favicon-32.png')]:
    icon.resize((size, size), Image.LANCZOS).save(IMG / name, optimize=True)
icon.resize((512, 512), Image.LANCZOS).save(IMG / 'icon-512.webp', quality=86, method=6)
# Header logo at 2x and 3x pixel density (shown at 32x32 CSS px).
for size in (64, 96):
    icon.resize((size, size), Image.LANCZOS).save(IMG / f'icon-{size}.webp', quality=88, method=6)

# Transparent logo mark for page headers.
m = mark.copy()
m.thumbnail((240, 240), Image.LANCZOS)
m.save(IMG / 'logo-mark.webp', quality=90, method=6)
m.save(IMG / 'logo-mark.png', optimize=True)


def glow(size, center, radius, colour, alpha):
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=colour + (alpha,))
    return layer.filter(ImageFilter.GaussianBlur(radius * 0.45))


def social_card(path_png, path_webp=None):
    W, H = 1200, 630
    card = Image.new('RGBA', (W, H), BG + (255,))
    card.alpha_composite(glow((W, H), (300, 315), 260, GOLD_SOFT, 60))
    card.alpha_composite(glow((W, H), (1050, 80), 220, GOLD, 22))
    logo = mark.copy()
    logo.thumbnail((300, 300), Image.LANCZOS)
    card.alpha_composite(logo, (300 - logo.width // 2, 315 - logo.height // 2))
    d = ImageDraw.Draw(card)
    x = 520
    d.text((x, 150), 'Thunder Wallet', font=font('700Bold', 72), fill=IVORY)
    d.text((x, 248), 'Free, offline-first expense', font=font('500Medium', 40), fill=GOLD)
    d.text((x, 298), 'tracker for Android', font=font('500Medium', 40), fill=GOLD)
    d.text((x, 380), 'Budgets · Bills · Analytics · CSV & PDF', font=font('400Regular', 30), fill=MUTED)
    d.text((x, 422), 'On-device card vault', font=font('400Regular', 30), fill=MUTED)
    d.rounded_rectangle([x, 492, x + 560, 548], radius=28, outline=GOLD + (140,), width=2)
    d.text((x + 28, 504), 'No account  ·  No cloud sync  ·  No ads', font=font('500Medium', 26), fill=IVORY)
    rgb = card.convert('RGB')
    rgb.save(path_png, optimize=True)
    if path_webp:
        rgb.save(path_webp, quality=88, method=6)


social_card(IMG / 'og-image.png', IMG / 'og-image.webp')
social_card(SOCIAL / 'social-preview-1200x630.png')

# GitHub repository social preview (1280x640 recommended by GitHub).
og = Image.open(IMG / 'og-image.png')
gh = Image.new('RGB', (1280, 640), BG)
gh.paste(og, (40, 5))
gh.save(SOCIAL / 'github-social-preview-1280x640.png', optimize=True)

for p in sorted(list(IMG.iterdir()) + list(SOCIAL.iterdir())):
    print(f'{p.relative_to(ROOT)}  {p.stat().st_size // 1024} KB')
