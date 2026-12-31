#!/usr/bin/env python3
"""Make the Google Play listing images.

    python3 marketing/play/make_images.py [folder with raw screenshots]

Always writes the icon and the feature graphic. With the raw screenshots from the
"Play screenshots" workflow it also writes the captioned phone screenshots.
Only the logo, plain colours, text and real screenshots are used: no app screen is drawn.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / 'listing'
FONTS = ROOT / 'node_modules/@expo-google-fonts/dm-sans'
INK = (10, 10, 11)        # the app's splash background
GOLD = (245, 184, 0)      # the lightning bolt
TEXT = (245, 245, 243)
SOFT = (176, 176, 172)
EDGE = (62, 62, 64)

# (raw picture, output name, caption)
SHOTS = [
    ('home', '1-home', 'Your month\nat a glance'),
    ('categories', '2-categories', 'See where\nyour money goes'),
    ('capture', '3-message', 'Turn a bank message\ninto an expense'),
    ('bills', '4-bills', 'Know which bills\nare due next'),
    ('activity', '5-activity', 'Every payment,\neasy to find'),
    ('cards', '6-cards', 'Cards stay hidden\nuntil you unlock them'),
]


def font(weight, size):
    return ImageFont.truetype(str(FONTS / f'{weight}/DMSans_{weight}.ttf'), size)


def rounded(size, radius):
    big = Image.new('L', (size[0] * 4, size[1] * 4), 0)
    ImageDraw.Draw(big).rounded_rectangle([0, 0, big.width - 1, big.height - 1], radius=radius * 4, fill=255)
    return big.resize(size, Image.LANCZOS)


def icon():
    # Play asks for a 512 x 512 32-bit PNG and rounds the corners itself.
    im = Image.open(ROOT / 'assets/icon.png').convert('RGB').resize((512, 512), Image.LANCZOS)
    im.convert('RGBA').save(OUT / 'icon-512.png', optimize=True)


def feature_graphic(home=None):
    # 1024 x 500, no transparency. Drawn at twice the size for smooth edges.
    w, h = 2048, 1000
    im = Image.new('RGB', (w, h), INK)
    d = ImageDraw.Draw(im)
    mark = Image.open(ROOT / 'assets/splash-mark.png').convert('RGBA')
    if home is not None:
        shot = Image.open(home).convert('RGB')
        sw = 640
        shot = shot.resize((sw, round(shot.height * sw / shot.width)), Image.LANCZOS)
        x, y = 1270, 130
        frame = 14
        d.rounded_rectangle([x - frame, y - frame, x + sw + frame, y + shot.height + frame], radius=78, fill=EDGE)
        im.paste(shot, (x, y), rounded(shot.size, 64))
        mark.thumbnail((250, 250), Image.LANCZOS)
        im.paste(mark, (150, 160), mark)
        d.text((150, 455), 'Thunder Wallet', font=font('700Bold', 132), fill=TEXT)
        d.text((150, 635), 'Expense tracking that', font=font('500Medium', 70), fill=GOLD)
        d.text((150, 722), 'stays on your phone', font=font('500Medium', 70), fill=GOLD)
    else:
        mark.thumbnail((520, 520), Image.LANCZOS)
        im.paste(mark, (170, (h - mark.height) // 2), mark)
        d.text((800, 330), 'Thunder Wallet', font=font('700Bold', 150), fill=TEXT)
        d.text((800, 530), 'Expense tracking that', font=font('500Medium', 76), fill=GOLD)
        d.text((800, 624), 'stays on your phone', font=font('500Medium', 76), fill=GOLD)
    im.resize((1024, 500), Image.LANCZOS).save(OUT / 'feature-graphic-1024x500.png', optimize=True)


def screenshot(raw, name, caption):
    # 1080 x 2160 (2:1): two lines of text, then the whole untouched screenshot.
    w, h = 1080, 2160
    im = Image.new('RGB', (w, h), INK)
    d = ImageDraw.Draw(im)
    d.multiline_text((w // 2, 88), caption, font=font('700Bold', 76), fill=TEXT, anchor='ma', align='center', spacing=14)
    shot = Image.open(raw).convert('RGB')
    top, bottom = 330, 70
    sh = h - top - bottom
    sw = round(shot.width * sh / shot.height)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    x, frame = (w - sw) // 2, 10
    d.rounded_rectangle([x - frame, top - frame, x + sw + frame, top + sh + frame], radius=64, fill=EDGE)
    im.paste(shot, (x, top), rounded(shot.size, 54))
    im.save(OUT / f'screenshot-{name}.png', optimize=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    raw = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    icon()
    feature_graphic(raw / 'home.png' if raw else None)
    if raw:
        for source, name, caption in SHOTS:
            screenshot(raw / f'{source}.png', name, caption)
    for p in sorted(OUT.glob('*.png')):
        im = Image.open(p)
        print(f'{p.name}  {im.width}x{im.height} {im.mode}  {p.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
