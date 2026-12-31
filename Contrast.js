// Pick readable text for a translucent fill (WCAG relative luminance).
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16));

const luminance = (c) => {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast of text on `fill` (at `opacity`) over `base`. #rrggbb colours only. */
export function contrastOn(text, fill, opacity, base) {
  const b = rgb(base);
  const behind = luminance(rgb(fill).map((v, i) => v * opacity + b[i] * (1 - opacity)));
  const front = luminance(rgb(text));
  return (Math.max(behind, front) + 0.05) / (Math.min(behind, front) + 0.05);
}

/** White or black, whichever is easier to read there. One of them always reaches 4.5:1. */
export function readableOn(fill, opacity, base) {
  return contrastOn('#FFFFFF', fill, opacity, base) >= contrastOn('#000000', fill, opacity, base) ? '#FFFFFF' : '#000000';
}
