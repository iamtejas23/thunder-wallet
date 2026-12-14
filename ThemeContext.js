import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, StatusBar, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const THEME_KEY = 'appTheme';
// 'system' follows the device setting; 'light' / 'dark' pin it.
export const THEME_PREFERENCES = ['system', 'light', 'dark'];
export const DEFAULT_THEME_PREFERENCE = 'system';

/*
 * Colour tokens. Every colour a screen draws comes from here, except content
 * that is intentionally fixed (bank-card artwork, third-party brand marks, the
 * splash screen, which must match the native Android splash).
 *
 * Main backgrounds are pure: #000000 in dark, #FFFFFF in light. Surfaces stay
 * distinct from them by tone (dark), or by a hairline border plus one soft
 * shadow (light, see Tokens.elevation). The tab bar sits on the main background
 * and is separated by its top hairline.
 *
 * Role tokens added for the theme fix:
 *   onAccent      text/icons drawn on an `accent` fill
 *   balanceCard   the balance card is a dark "ink" object in BOTH themes, a
 *                 deliberate choice (like a physical card in a wallet), so its
 *                 contents use the fixed onInk* tokens, never text1/text2,
 *                 and status colours on it come from darkColors.
 *   chart         categorical series colours (light set is darker for contrast)
 *   scrim         dimmed backdrop behind modals and sheets
 *   sheet/handle  bottom-sheet surface and its grab handle
 *   onColor       text/icons on a saturated fill (switch thumbs, brand marks)
 *   onIncome/onExpense  text on an income / expense fill
 *   shadow        the one shadow colour per theme
 *   placeholder   TextInput placeholder colour
 */
// Shared values. Gold comes from the logo's bolt (see SplashScreen).
const GOLD = '#E8B93A';
const INK_TEXT = '#12151C';

export const darkColors = {
  // Surfaces: neutral charcoal (equal R, G and B), one step apart on pure black.
  bg: '#000000',
  card: '#141414',
  cardInner: '#1F1F1F',
  border: 'rgba(255,255,255,0.08)',
  divider: 'rgba(255,255,255,0.06)',
  // Text
  text1: '#ECEEF2',
  text2: '#9BA1AD',
  text3: '#858B98',
  placeholder: '#858B98',
  // Accent: `accent` is safe for text/icons; `accentFill` only behind onAccent.
  accent: GOLD,
  accentFill: GOLD,
  onAccent: INK_TEXT,
  accentBg: 'rgba(232,185,58,0.12)',
  accentBorder: 'rgba(232,185,58,0.40)',
  // Money
  income: '#5FB894',
  incomeBg: 'rgba(95,184,148,0.12)',
  expense: '#E07B72',
  expenseBg: 'rgba(224,123,114,0.12)',
  // Legacy hues, muted while screens move off them (Part 2 removes them).
  amber: '#D9A54A',
  amberBg: 'rgba(217,165,74,0.12)',
  // Chrome
  tab: '#000000',
  tabBorder: 'rgba(255,255,255,0.08)',
  balanceCard: '#1A1A1A',
  onInk: '#F2F3F5',
  onInk2: '#A7ADB8',
  onInk3: '#868C98',
  inkBorder: 'rgba(255,255,255,0.10)',
  scrim: 'rgba(0,0,0,0.64)',
  sheet: '#141414',
  handle: 'rgba(255,255,255,0.16)',
  shadow: '#000000',
  onColor: '#FFFFFF',
  onIncome: INK_TEXT,
  onExpense: INK_TEXT,
  chart: ['#E8B93A', '#8FA3BF', '#5FB894', '#C98F86', '#B7A4D6', '#7FB3C2'],
  chartOther: '#5B616E',
  isDark: true,
};

export const lightColors = {
  bg: '#FFFFFF',
  card: '#FFFFFF',
  cardInner: '#F6F7F9',
  border: 'rgba(18,21,28,0.10)',
  divider: 'rgba(18,21,28,0.07)',
  text1: '#12151C',
  text2: '#5A6170',
  text3: '#676D7B',
  placeholder: '#676D7B',
  accent: '#8A6200',
  accentFill: GOLD,
  onAccent: INK_TEXT,
  accentBg: 'rgba(232,185,58,0.16)',
  accentBorder: 'rgba(138,98,0,0.35)',
  income: '#1E7350',
  incomeBg: 'rgba(30,115,80,0.08)',
  expense: '#B03A32',
  expenseBg: 'rgba(176,58,50,0.08)',
  amber: '#8F5B00',
  amberBg: 'rgba(143,91,0,0.08)',
  tab: '#FFFFFF',
  tabBorder: 'rgba(18,21,28,0.10)',
  balanceCard: '#171717',
  onInk: '#F2F3F5',
  onInk2: '#A7ADB8',
  onInk3: '#868C98',
  inkBorder: 'rgba(255,255,255,0.08)',
  scrim: 'rgba(18,21,28,0.40)',
  sheet: '#FFFFFF',
  handle: 'rgba(18,21,28,0.14)',
  shadow: '#12151C',
  onColor: '#FFFFFF',
  onIncome: '#FFFFFF',
  onExpense: '#FFFFFF',
  chart: ['#B8860B', '#46607F', '#1E7350', '#A4544B', '#6E5A9A', '#2F7A8C'],
  chartOther: '#A3A8B2',
  isDark: false,
};

/** `alpha('#34D399', 0.12)` → 'rgba(52,211,153,0.12)'. Hex (#rgb / #rrggbb) only. */
export function alpha(hex, a) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function isThemePreference(v) {
  return THEME_PREFERENCES.includes(v);
}

// ── Startup preload (read before the first render, like loadCurrency) ─────────
let currentPreference = DEFAULT_THEME_PREFERENCE;
let loadPromise = null;

function applyNativeScheme(pref) {
  // Native dialogs, pickers and the keyboard follow the in-app choice too.
  try { Appearance.setColorScheme?.(pref === 'system' ? 'unspecified' : pref); } catch {}
}

export function loadThemePreference() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_KEY);
        if (isThemePreference(stored)) currentPreference = stored;
      } catch {
        // Storage unavailable: follow the system rather than block startup.
      }
      applyNativeScheme(currentPreference);
      return currentPreference;
    })();
  }
  return loadPromise;
}

const ThemeContext = createContext({
  C: darkColors,
  isDark: true,
  preference: DEFAULT_THEME_PREFERENCE,
  setPreference: () => {},
});

export const ThemeProvider = ({ children }) => {
  const [preference, setPref] = useState(currentPreference);
  // useColorScheme already listens to Appearance changes.
  const system = useColorScheme();

  // If the provider mounted before the preload finished, pick it up.
  useEffect(() => {
    let alive = true;
    loadThemePreference().then((p) => { if (alive) setPref(p); });
    return () => { alive = false; };
  }, []);

  const isDark = preference === 'system' ? system !== 'light' : preference === 'dark';

  const setPreference = useCallback(async (next) => {
    if (!isThemePreference(next)) return;
    currentPreference = next;
    setPref(next);
    applyNativeScheme(next);
    try { await AsyncStorage.setItem(THEME_KEY, next); } catch {}
  }, []);

  const value = useMemo(() => ({
    C: isDark ? darkColors : lightColors,
    isDark,
    preference,
    setPreference,
  }), [isDark, preference, setPreference]);

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

/**
 * Theme-dependent styles: declare `const makeStyles = (C) => StyleSheet.create({...})`
 * at module level, then `const styles = useThemedStyles(makeStyles)` in a component.
 * Built once per theme and shared by every component that asks.
 */
const styleCache = new WeakMap();
export function useThemedStyles(makeStyles) {
  const { C } = useTheme();
  let perTheme = styleCache.get(makeStyles);
  if (!perTheme) { perTheme = new WeakMap(); styleCache.set(makeStyles, perTheme); }
  let styles = perTheme.get(C);
  if (!styles) { styles = makeStyles(C); perTheme.set(C, styles); }
  return styles;
}
