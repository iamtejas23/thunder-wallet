import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme, useThemedStyles } from './ThemeContext';
import { Font, T } from './Typography';
import { HIT, S } from './Tokens';
import {
  EMPTY_LOCKOUT,
  attemptsLeft,
  effectiveRemainingMs,
  formatRemaining,
  loadLockout,
  monoNow,
  reanchorLockout,
  recordFailure,
  saveLockout,
  wallRemainingMs,
} from './PinLockout';

let LocalAuthentication;
try {
  LocalAuthentication = require('expo-local-authentication');
} catch {
  LocalAuthentication = {
    hasHardwareAsync: async () => false,
    isEnrolledAsync: async () => false,
    authenticateAsync: async () => ({ success: false }),
  };
}

export const PIN_KEY = 'appPin';
export const PIN_ENABLED_KEY = 'pinEnabled';

const KEYS = ['1','2','3','4','5','6','7','8','9','','0','⌫'];

/** Read PIN from SecureStore; migrate plaintext AsyncStorage PIN once. */
export async function getStoredPin() {
  try {
    const secure = await SecureStore.getItemAsync(PIN_KEY);
    if (secure) return secure;
    const legacy = await AsyncStorage.getItem(PIN_KEY);
    if (legacy) {
      await SecureStore.setItemAsync(PIN_KEY, legacy);
      await AsyncStorage.removeItem(PIN_KEY);
      return legacy;
    }
  } catch (_) {}
  return null;
}

export async function setStoredPin(pin) {
  await SecureStore.setItemAsync(PIN_KEY, pin);
  try { await AsyncStorage.removeItem(PIN_KEY); } catch (_) {}
}

export async function clearStoredPin() {
  try { await SecureStore.deleteItemAsync(PIN_KEY); } catch (_) {}
  try { await AsyncStorage.removeItem(PIN_KEY); } catch (_) {}
  await AsyncStorage.removeItem(PIN_ENABLED_KEY);
}

export default function PinScreen({ mode = 'check', onSuccess, onCancel }) {
  const { C } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [digits, setDigits] = useState([]);
  const [confirmDigits, setConfirmDigits] = useState(null);
  const initialPhase = mode === 'setup' ? 'enter' : mode === 'change' ? 'verify' : 'check';
  const [phase, setPhase] = useState(initialPhase);
  const [error, setError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  // Persistent lockout (PinLockout.js). Verifying modes stay disabled until the
  // stored counter is loaded, so a restart can never grant fresh attempts.
  const usesLockout = mode !== 'setup';
  const [lockLoaded, setLockLoaded] = useState(!usesLockout);
  const [lockRemain, setLockRemain] = useState(0); // ms
  const lockRef = useRef(EMPTY_LOCKOUT);
  const monoUntilRef = useRef(0);
  const checkingRef = useRef(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const locked = lockRemain > 0;
  const inputDisabled = locked || !lockLoaded;

  const applyLock = (state) => {
    lockRef.current = state;
    const remain = wallRemainingMs(state, Date.now());
    monoUntilRef.current = remain > 0 ? monoNow() + remain : 0;
    setLockRemain(remain);
  };

  useEffect(() => {
    if (!usesLockout) return undefined;
    let cancelled = false;
    (async () => {
      const loaded = await loadLockout(SecureStore);
      const anchored = reanchorLockout(loaded, Date.now());
      if (anchored !== loaded) await saveLockout(SecureStore, anchored);
      if (cancelled) return;
      applyLock(anchored);
      setLockLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [usesLockout]);

  useEffect(() => {
    if (!lockLoaded) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const compatible = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        if (!cancelled && compatible && enrolled) {
          setBioAvailable(true);
          if (mode === 'check') tryBiometric();
        }
      } catch (_) {}
    })();
    return () => { cancelled = true; };
  }, [mode, lockLoaded]);

  useEffect(() => {
    if (!locked) return undefined;
    const tick = () => {
      // Clock moved back below the lock start: restart that lock from now (bounded).
      const anchored = reanchorLockout(lockRef.current, Date.now());
      if (anchored !== lockRef.current) {
        lockRef.current = anchored;
        saveLockout(SecureStore, anchored);
      }
      const left = effectiveRemainingMs(lockRef.current, Date.now(), monoUntilRef.current, monoNow());
      setLockRemain(left);
      if (left <= 0) { monoUntilRef.current = 0; setError(''); }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [locked]);

  const resetLockout = async () => {
    applyLock({ ...EMPTY_LOCKOUT });
    await saveLockout(SecureStore, EMPTY_LOCKOUT);
  };

  const tryBiometric = async () => {
    if (inputDisabled) return;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Thunder Wallet',
        fallbackLabel: 'Use PIN',
        cancelLabel: 'Cancel',
      });
      if (result.success) {
        await resetLockout();
        onSuccess();
      }
    } catch (_) {}
  };

  const shake = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    Vibration.vibrate(200);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };

  /**
   * Compare against the stored PIN. The attempt is persisted as a failure BEFORE
   * comparing, so killing the app mid-check still counts; success clears it.
   */
  const verifyPin = async (pin) => {
    const pending = recordFailure(lockRef.current, Date.now());
    await saveLockout(SecureStore, pending);
    const saved = await getStoredPin();
    if (saved && pin === saved) {
      await resetLockout();
      return true;
    }
    applyLock(pending);
    shake();
    setError(pending.lockMs
      ? `Too many attempts. Try again in ${formatRemaining(pending.lockMs)}.`
      : `Wrong PIN. Try again. (${attemptsLeft(pending)} left)`);
    setDigits([]);
    return false;
  };

  const handleKey = async (key) => {
    if (key === '' || inputDisabled || checkingRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (key === '⌫') {
      setDigits((d) => d.slice(0, -1));
      setError('');
      return;
    }

    const next = [...digits, key];
    setDigits(next);
    if (next.length < 4) return;
    const pin = next.join('');

    if (mode === 'setup') {
      if (phase === 'enter') {
        setConfirmDigits(pin);
        setDigits([]);
        setPhase('confirm');
      } else {
        if (pin === confirmDigits) {
          await setStoredPin(pin);
          await AsyncStorage.setItem(PIN_ENABLED_KEY, 'true');
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onSuccess();
        } else {
          shake();
          setError("PINs don't match. Try again.");
          setDigits([]);
          setPhase('enter');
          setConfirmDigits(null);
        }
      }

    } else if (mode === 'change') {
      if (phase === 'verify') {
        checkingRef.current = true;
        try {
          if (await verifyPin(pin)) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setDigits([]);
            setError('');
            setPhase('enter');
          }
        } finally {
          checkingRef.current = false;
        }
      } else if (phase === 'enter') {
        setConfirmDigits(pin);
        setDigits([]);
        setPhase('confirm');
      } else {
        if (pin === confirmDigits) {
          await setStoredPin(pin);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onSuccess();
        } else {
          shake();
          setError("PINs don't match. Try again.");
          setDigits([]);
          setPhase('enter');
          setConfirmDigits(null);
        }
      }

    } else {
      checkingRef.current = true;
      let ok = false;
      try {
        ok = await verifyPin(pin);
      } finally {
        checkingRef.current = false;
      }
      if (ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onSuccess();
      }
    }
  };

  const title =
    mode === 'setup'
      ? phase === 'enter' ? 'Create a 4-digit PIN' : 'Confirm your PIN'
      : mode === 'change'
        ? phase === 'verify' ? 'Enter current PIN' : phase === 'enter' ? 'Enter new PIN' : 'Confirm new PIN'
        : 'Enter PIN to unlock';

  const message = locked ? `Locked. Try again in ${formatRemaining(lockRemain)}.` : error;

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.inner}>
        <View style={styles.header}>
          <Ionicons name="lock-closed-outline" size={24} color={C.text2} />
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>Thunder Wallet</Text>
        </View>

        <View style={{ alignItems: 'center', gap: S.md }}>
          <Animated.View
            accessible
            accessibilityLabel={`${digits.length} of 4 digits entered`}
            style={[styles.dotsRow, { transform: [{ translateX: shakeAnim }] }]}
          >
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={[styles.pinDot, digits.length > i && styles.pinDotFilled]}
              />
            ))}
          </Animated.View>
          <Text accessibilityLiveRegion="polite" style={styles.error}>{message || ' '}</Text>
        </View>

        <View style={styles.keypad}>
          {KEYS.map((k, i) => (
            k === '' ? <View key={i} style={styles.keySpacer} /> : (
              <TouchableOpacity
                key={i}
                style={[styles.key, k === '⌫' && styles.keyPlain, inputDisabled && { opacity: 0.35 }]}
                onPress={() => handleKey(k)}
                disabled={inputDisabled}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={k === '⌫' ? 'Delete' : `Digit ${k}`}
              >
                {k === '⌫'
                  ? <Ionicons name="backspace-outline" size={26} color={C.text1} />
                  : <Text style={styles.keyText}>{k}</Text>}
              </TouchableOpacity>
            )
          ))}
        </View>

        <View style={styles.bottomRow}>
          {bioAvailable && mode === 'check' && !inputDisabled && (
            <TouchableOpacity onPress={tryBiometric} style={styles.textBtn} accessibilityRole="button" accessibilityLabel="Unlock with fingerprint">
              <Ionicons name="finger-print" size={22} color={C.text1} />
              <Text style={styles.textBtnLabel}>Use fingerprint</Text>
            </TouchableOpacity>
          )}
          {onCancel && (
            <TouchableOpacity onPress={onCancel} style={styles.textBtn} accessibilityRole="button">
              <Text style={styles.textBtnLabel}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (C) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: S.x3, paddingHorizontal: S.xl },
  header: { alignItems: 'center', gap: S.xs },
  title: { ...T.heading, color: C.text1, marginTop: S.xs, textAlign: 'center' },
  subtitle: { ...T.caption, color: C.text2 },
  dotsRow: { flexDirection: 'row', gap: S.lg },
  pinDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: C.text3, backgroundColor: 'transparent' },
  pinDotFilled: { backgroundColor: C.text1, borderColor: C.text1 },
  error: { ...T.bodyStrong, color: C.expense, minHeight: 21, paddingHorizontal: S.sm, textAlign: 'center' },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: S.xl, rowGap: S.md, width: '100%', maxWidth: 312 },
  key: { width: 76, height: 76, borderRadius: 38, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  keyPlain: { backgroundColor: 'transparent', borderColor: 'transparent' },
  keySpacer: { width: 76, height: 76 },
  keyText: { color: C.text1, fontSize: 30, fontFamily: Font.regular, fontVariant: ['tabular-nums'] },
  bottomRow: { flexDirection: 'row', gap: S.xl, alignItems: 'center', minHeight: HIT },
  textBtn: { alignItems: 'center', flexDirection: 'row', gap: S.xs, justifyContent: 'center', minHeight: HIT, paddingHorizontal: S.sm },
  textBtnLabel: { ...T.bodyStrong, color: C.text1 },
});
