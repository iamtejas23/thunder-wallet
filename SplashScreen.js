import * as React from 'react';
import { Animated, Easing, StatusBar, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useReducedMotion } from 'react-native-reanimated';

// ── Splash palette ─────────────────────────────────────────────────────────────
// SPLASH_BG must match `splashscreen_background` in
// android/app/src/main/res/values/colors.xml so the hand-off from the native
// launch screen is seamless (checked by tests/splash.test.js).
export const SPLASH_BG = '#0A0A0B';
const GOLD = '#FDC816';          // sampled from the logo's bolt
const GOLD_SOFT = '#E9B949';
const IVORY = '#F4EFE6';

// First-frame geometry mirrors the native splash image (288dp canvas, 132dp
// logo, 92dp radial glow with alpha 0.20·(1−r/R)²).
const LOGO_W = 132;
const LOGO_H = LOGO_W * (557 / 600);
const GLOW_R = 92;
const GLOW_A = 0.2;

const MIN_VISIBLE_MS = 1100;     // long enough for the intro to read, no longer
const LOADER_DELAY_MS = 1300;    // loader only appears if startup is slow
const EXIT_MS = 320;

const ease = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Animated in-app splash. Starts pixel-matched to the native launch screen,
 * then lifts the logo, reveals the wordmark and fades into the app.
 *
 * Props:
 *  - ready: app data/fonts are loaded and the app can be shown
 *  - fontsLoaded: brand fonts available (wordmark waits for them)
 *  - onExitStart: called when the fade-out begins (mount the app underneath)
 *  - onFinish: called once the splash is fully transparent
 */
export default function SplashScreen({ ready, fontsLoaded, onExitStart, onFinish }) {
  const reduceMotion = useReducedMotion();
  const lift = React.useRef(new Animated.Value(0)).current;
  const wordmark = React.useRef(new Animated.Value(0)).current;
  const tagline = React.useRef(new Animated.Value(0)).current;
  const loaderAlpha = React.useRef(new Animated.Value(0)).current;
  const shimmer = React.useRef(new Animated.Value(0)).current;
  const exit = React.useRef(new Animated.Value(0)).current;

  const [minElapsed, setMinElapsed] = React.useState(false);
  const exitingRef = React.useRef(false);

  // Intro: logo lifts and settles (instantly when the system asks for reduced motion).
  React.useEffect(() => {
    if (reduceMotion) lift.setValue(1);
    else Animated.timing(lift, { toValue: 1, duration: 760, delay: 140, easing: ease, useNativeDriver: true }).start();
    const minTimer = setTimeout(() => setMinElapsed(true), MIN_VISIBLE_MS);
    const loaderTimer = setTimeout(() => {
      if (exitingRef.current) return;
      Animated.timing(loaderAlpha, { toValue: 1, duration: 400, useNativeDriver: true }).start();
      if (!reduceMotion) Animated.loop(Animated.timing(shimmer, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true })).start();
    }, LOADER_DELAY_MS);
    return () => { clearTimeout(minTimer); clearTimeout(loaderTimer); };
  }, [lift, loaderAlpha, reduceMotion, shimmer]);

  // Wordmark waits for the brand font so it never re-flows mid-animation.
  React.useEffect(() => {
    if (!fontsLoaded) return;
    if (reduceMotion) { wordmark.setValue(1); tagline.setValue(1); return; }
    Animated.stagger(140, [
      Animated.timing(wordmark, { toValue: 1, duration: 620, delay: 260, easing: ease, useNativeDriver: true }),
      Animated.timing(tagline, { toValue: 1, duration: 560, easing: ease, useNativeDriver: true }),
    ]).start();
  }, [fontsLoaded, reduceMotion, tagline, wordmark]);

  // Exit as soon as the app is ready (after the short minimum).
  React.useEffect(() => {
    if (!ready || !minElapsed || exitingRef.current) return;
    exitingRef.current = true;
    onExitStart?.();
    Animated.timing(exit, { toValue: 1, duration: EXIT_MS, easing: Easing.out(Easing.quad), useNativeDriver: true })
      .start(() => onFinish?.());
  }, [exit, minElapsed, onExitStart, onFinish, ready]);

  const logoStyle = {
    transform: [
      { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }) },
      { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) },
    ],
  };
  const glowStyle = {
    transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }) }],
  };
  const rise = (v, from) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  });

  return (
    <Animated.View
      pointerEvents={ready ? 'none' : 'auto'}
      accessibilityRole="progressbar"
      accessibilityLabel="Thunder Wallet is loading"
      style={[StyleSheet.absoluteFill, s.root, {
        opacity: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ scale: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }],
      }]}
    >
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />

      {/* Gold glow — same radial falloff as the native splash image */}
      <View style={s.layer} pointerEvents="none">
        <Animated.View style={glowStyle}>
          <Svg width={GLOW_R * 2} height={GLOW_R * 2}>
            <Defs>
              <RadialGradient id="tw_splash_glow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={GOLD} stopOpacity={GLOW_A} />
                <Stop offset="0.25" stopColor={GOLD} stopOpacity={GLOW_A * 0.5625} />
                <Stop offset="0.5" stopColor={GOLD} stopOpacity={GLOW_A * 0.25} />
                <Stop offset="0.75" stopColor={GOLD} stopOpacity={GLOW_A * 0.0625} />
                <Stop offset="1" stopColor={GOLD} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={GLOW_R} cy={GLOW_R} r={GLOW_R} fill="url(#tw_splash_glow)" />
          </Svg>
        </Animated.View>
      </View>

      {/* Logo */}
      <View style={s.layer} pointerEvents="none">
        <Animated.Image
          source={require('./assets/splash-mark.png')}
          style={[{ width: LOGO_W, height: LOGO_H }, logoStyle]}
          resizeMode="contain"
        />
      </View>

      {/* Wordmark + tagline */}
      <View style={s.layer} pointerEvents="none">
        <View style={s.textBlock}>
          <Animated.Text style={[s.wordmark, fontsLoaded && s.wordmarkFont, rise(wordmark, 10)]}>
            Thunder Wallet
          </Animated.Text>
          <Animated.Text style={[s.tagline, fontsLoaded && s.taglineFont, rise(tagline, 6)]}>
            Private and offline
          </Animated.Text>
        </View>
      </View>

      {/* Hairline loader — only shown when startup is slow */}
      <Animated.View style={[s.loader, { opacity: loaderAlpha }]} pointerEvents="none">
        <View style={s.loaderTrack}>
          <Animated.View style={[s.loaderShine, {
            transform: [{ translateX: shimmer.interpolate({ inputRange: [0, 1], outputRange: [-28, 72] }) }],
          }]} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { backgroundColor: SPLASH_BG },
  layer: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  textBlock: { alignItems: 'center', transform: [{ translateY: 74 }] },
  wordmark: { color: IVORY, fontSize: 24, letterSpacing: -0.3, lineHeight: 30 },
  wordmarkFont: { fontFamily: 'DMSans_600SemiBold' },
  tagline: { color: GOLD_SOFT, fontSize: 14, lineHeight: 20, marginTop: 6 },
  taglineFont: { fontFamily: 'DMSans_400Regular' },
  loader: { alignItems: 'center', bottom: 72, left: 0, position: 'absolute', right: 0 },
  loaderTrack: { backgroundColor: 'rgba(253,200,22,0.12)', borderRadius: 1, height: 1.5, overflow: 'hidden', width: 72 },
  loaderShine: { backgroundColor: GOLD, borderRadius: 1, height: 1.5, width: 28 },
});
