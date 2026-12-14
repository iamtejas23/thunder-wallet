// Layout tokens. Use only these values for radius and spacing.

// Radius: small controls, grouped lists / buttons / inputs, cards / sheets.
export const R = {
  sm: 8,
  md: 14,
  lg: 22,
  pill: 999,
};

// Spacing on a 4pt grid. Screen gutter is S.gutter.
export const S = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  x3: 40,
  x4: 56,
  gutter: 20,
};

// Minimum touch target (iOS HIG 44pt, Android 48dp: 48 where it fits).
export const HIT = 44;
export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 };

// One elevation recipe per theme. Dark separates surfaces by tone + hairline,
// so it carries no shadow; light gets one soft, offset shadow.
export function elevation(C, level = 1) {
  if (C.isDark) return { elevation: 0, shadowOpacity: 0 };
  if (level === 2) {
    return { shadowColor: C.shadow, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.12, shadowRadius: 28, elevation: 8 };
  }
  return { shadowColor: C.shadow, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 };
}

// Motion durations (ms). Exits are shorter than entrances.
export const MOTION = {
  press: 120,
  sheetIn: 260,
  sheetOut: 200,
  number: 300,
};
