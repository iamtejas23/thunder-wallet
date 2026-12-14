import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Clipboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import { useIsFocused } from '@react-navigation/native';
import { useReducedMotion } from 'react-native-reanimated';
import { darkColors, useTheme } from './ThemeContext';
import MeshBackground from './MeshBackground';
import { Font, T } from './Typography';
import { HIT, R, S, elevation, hitSlop } from './Tokens';
import { Button, Chip, FieldLabel, Input } from './Sheet';

const CARDS_META_KEY   = 'cards_meta_v2';
const CARDS_LEGACY_KEY = 'saved_cards_v1';
const SECURE_PREFIX    = 'twc_'; // short alphanumeric key prefix (matches PIN-style SecureStore usage)
const CLIPBOARD_CLEAR_MS = 30000;
const REVEAL_TTL_SEC = 30;

/** Always normalize card ids — AsyncStorage JSON can turn them into numbers. */
function normId(id) {
  return String(id ?? '');
}

/**
 * SecureStore keys: alphanumeric + . - _ only.
 * Keep keys short — same simple style as PIN storage (no iOS-only options on Android).
 */
function secureKey(id) {
  return `${SECURE_PREFIX}${normId(id).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

function legacySecureKeys(id) {
  const n = normId(id);
  return [
    secureKey(n),
    `card_secure_${n}`,
    `card_secure_${n.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
  ];
}

// ── Card type detection ────────────────────────────────────────────────────────
function detectCardType(num) {
  const n = (num || '').replace(/\s/g, '');
  if (/^4/.test(n)) return 'VISA';
  if (/^5[1-5]/.test(n) || /^2[2-7]/.test(n)) return 'MASTERCARD';
  if (/^3[47]/.test(n)) return 'AMEX';
  if (/^6/.test(n)) return 'RUPAY';
  return 'CARD';
}

function digitsOnly(num) {
  return (num || '').replace(/\D/g, '');
}

function last4Of(num) {
  const d = digitsOnly(num);
  return d.length >= 4 ? d.slice(-4) : '';
}

/** Luhn check — rejects typos / invalid PANs before they hit SecureStore. */
function luhnValid(num) {
  const d = digitsOnly(num);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = parseInt(d[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function toMeta(card) {
  return {
    id: normId(card.id),
    holderName: card.holderName || '',
    expiry: card.expiry || '',
    type: card.type || detectCardType(card.number),
    last4: card.last4 || last4Of(card.number),
  };
}

function parseSecurePayload(raw) {
  if (!raw) return { number: '', cvv: '' };
  // New compact format: "number|cvv"
  if (typeof raw === 'string' && raw.includes('|') && !raw.trim().startsWith('{')) {
    const [number, cvv = ''] = raw.split('|');
    return { number: digitsOnly(number), cvv: digitsOnly(cvv) };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      number: digitsOnly(parsed.number ?? parsed.n ?? ''),
      cvv: digitsOnly(parsed.cvv ?? parsed.c ?? ''),
    };
  } catch {
    return { number: digitsOnly(raw), cvv: '' };
  }
}

// ── SecureStore helpers (same simple API style as PIN — no platform options) ───
async function writeSecure(id, number, cvv) {
  const key = secureKey(id);
  const pan = digitsOnly(number);
  const cvc = digitsOnly(cvv);
  if (!pan) throw new Error('Card number is empty — nothing to store securely.');

  const available = await SecureStore.isAvailableAsync();
  if (!available) throw new Error('Secure storage is not available on this device.');

  // Compact string value (PIN-style). Avoid JSON + iOS-only options that broke Android reads.
  const payload = `${pan}|${cvc}`;
  await SecureStore.setItemAsync(key, payload);

  const verify = await SecureStore.getItemAsync(key);
  const parsed = parseSecurePayload(verify);
  if (parsed.number !== pan) {
    throw new Error('Secure storage write verification failed. Please try again.');
  }
}

async function readSecure(id) {
  try {
    const available = await SecureStore.isAvailableAsync();
    if (!available) return { number: '', cvv: '' };

    for (const key of legacySecureKeys(id)) {
      try {
        const raw = await SecureStore.getItemAsync(key);
        const parsed = parseSecurePayload(raw);
        if (parsed.number || parsed.cvv) return parsed;
      } catch {}
    }
  } catch {}
  return { number: '', cvv: '' };
}

async function deleteSecure(id) {
  for (const key of legacySecureKeys(id)) {
    try { await SecureStore.deleteItemAsync(key); } catch {}
  }
}

// ── Legacy migration (XOR decode, one-time) ───────────────────────────────────
function xorDecode(encoded, key) {
  try {
    const raw = atob(encoded);
    return Array.from(raw).map((c, i) =>
      String.fromCharCode(c.charCodeAt(0) ^ key.charCodeAt(i % key.length))
    ).join('');
  } catch { return ''; }
}
async function migrateFromLegacy() {
  try {
    const raw = await AsyncStorage.getItem(CARDS_LEGACY_KEY);
    if (!raw) return false;
    const KEY = 'tw_card_k3y_2025';
    const old = JSON.parse(raw);
    const meta = [];
    for (const c of old) {
      const id = c.id || String(Date.now() + Math.random());
      const number = c._num ? xorDecode(c._num, KEY) : (c.number !== '****' ? c.number : '');
      const cvv = c._cvv ? xorDecode(c._cvv, KEY) : (c.cvv !== '***' ? c.cvv : '');
      await writeSecure(id, number, cvv);
      meta.push(toMeta({
        id,
        holderName: c.holderName || '',
        expiry: c.expiry || '',
        type: c.type || detectCardType(number),
        number,
      }));
    }
    // Merge with any cards saved since (never replace existing metadata), then
    // drop the legacy copy only after the merged list is safely written.
    const existingRaw = await AsyncStorage.getItem(CARDS_META_KEY);
    const existing = existingRaw ? JSON.parse(existingRaw) : [];
    if (!Array.isArray(existing)) return false;
    const existingIds = new Set(existing.map((m) => normId(m.id)));
    const merged = [...existing, ...meta.filter((m) => !existingIds.has(normId(m.id)))];
    await AsyncStorage.setItem(CARDS_META_KEY, JSON.stringify(merged));
    await AsyncStorage.removeItem(CARDS_LEGACY_KEY);
    return true;
  } catch { return false; }
}

/**
 * Load only non-sensitive metadata into React state.
 * Full PAN/CVV stay in SecureStore until biometric reveal/edit.
 */
async function loadCardMeta() {
  try {
    await migrateFromLegacy();
    const metaRaw = await AsyncStorage.getItem(CARDS_META_KEY);
    if (!metaRaw) return [];
    const meta = JSON.parse(metaRaw);
    let dirty = false;
    const cleaned = [];
    const seen = new Set();
    for (const m of meta) {
      const id = normId(m.id);
      if (!id || seen.has(id)) {
        dirty = true;
        continue;
      }
      seen.add(id);
      let last4 = m.last4 || '';
      if (!last4) {
        const sec = await readSecure(id);
        last4 = last4Of(sec.number);
        dirty = true;
      }
      if (String(m.id) !== id) dirty = true;
      cleaned.push({
        id,
        holderName: m.holderName || '',
        expiry: m.expiry || '',
        type: m.type || 'CARD',
        last4,
      });
    }
    if (dirty) await AsyncStorage.setItem(CARDS_META_KEY, JSON.stringify(cleaned));
    return cleaned;
  } catch { return []; }
}

async function upsertCard(card) {
  const id = normId(card.id);
  await writeSecure(id, card.number, card.cvv);
  const metaRaw = await AsyncStorage.getItem(CARDS_META_KEY);
  const meta = metaRaw ? JSON.parse(metaRaw) : [];
  const entry = toMeta({ ...card, id });
  const idx = meta.findIndex((m) => normId(m.id) === id);
  if (idx >= 0) meta[idx] = entry;
  else meta.push(entry);
  // Drop any duplicate id variants (number vs string)
  const deduped = [];
  const seen = new Set();
  for (const m of meta) {
    const mid = normId(m.id);
    if (seen.has(mid)) continue;
    seen.add(mid);
    deduped.push({ ...m, id: mid });
  }
  await AsyncStorage.setItem(CARDS_META_KEY, JSON.stringify(deduped));
  return entry;
}

async function deleteOneCard(cards, idx) {
  const target = cards[idx];
  if (!target) return cards;
  await deleteSecure(target.id);
  const next = cards.filter((_, i) => i !== idx).map((c) => toMeta({ ...c, id: normId(c.id) }));
  await AsyncStorage.setItem(CARDS_META_KEY, JSON.stringify(next));
  return next;
}

/** Wipe all card metadata and SecureStore PAN/CVV entries (used by app reset). */
export async function clearAllCardData() {
  try {
    const metaRaw = await AsyncStorage.getItem(CARDS_META_KEY);
    if (metaRaw) {
      const meta = JSON.parse(metaRaw);
      if (Array.isArray(meta)) {
        await Promise.all(meta.map((c) => deleteSecure(c.id)));
      }
    }
    await AsyncStorage.multiRemove([CARDS_META_KEY, CARDS_LEGACY_KEY]);
  } catch {}
}

async function isDuplicateNumber(number, excludeId, existingCards) {
  const incoming = digitsOnly(number);
  const exclude = excludeId != null ? normId(excludeId) : null;
  for (const c of existingCards) {
    if (exclude && normId(c.id) === exclude) continue;
    const sec = await readSecure(c.id);
    if (digitsOnly(sec.number) === incoming) return true;
  }
  return false;
}

// ── Input formatters ───────────────────────────────────────────────────────────
function formatCardNumber(val) {
  const digits = val.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}
function formatExpiry(val) {
  const digits = val.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return digits;
}

// ── Card artwork ───────────────────────────────────────────────────────────────
// Fixed, theme-independent artwork: deep, quiet tones per network so the
// card reads as an object, not a gradient. Text on it uses the ink tokens.
const CARD_FACE = {
  VISA: '#1F2A4D', MASTERCARD: '#1E1F24',
  AMEX: '#173B33', RUPAY: '#1B2F57', CARD: '#1A1F2A',
};
const INK = darkColors;

// ── Card brand mark ────────────────────────────────────────────────────────────
function CardBrandMark({ type, size = 'large' }) {
  const isLarge = size === 'large';

  if (type === 'VISA') return (
    <Text style={{ color: '#FFFFFF', fontFamily: Font.bold, fontStyle: 'italic', fontSize: isLarge ? 22 : 12, letterSpacing: 1 }}>VISA</Text>
  );
  if (type === 'MASTERCARD') return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: isLarge ? 26 : 14, height: isLarge ? 26 : 14, borderRadius: isLarge ? 13 : 7, backgroundColor: '#EB001B' }} />
      <View style={{ width: isLarge ? 26 : 14, height: isLarge ? 26 : 14, borderRadius: isLarge ? 13 : 7, backgroundColor: '#F79E1B', marginLeft: isLarge ? -10 : -5, opacity: 0.92 }} />
    </View>
  );
  if (type === 'AMEX') return (
    <Text style={{ color: '#FFFFFF', fontFamily: Font.semiBold, fontSize: isLarge ? 12 : 7, letterSpacing: 1.5, textAlign: 'right' }}>AMERICAN{'\n'}EXPRESS</Text>
  );
  if (type === 'RUPAY') return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontFamily: Font.semiBold, fontSize: isLarge ? 15 : 9 }}>Ru</Text>
      <Text style={{ color: '#F7A800', fontFamily: Font.semiBold, fontSize: isLarge ? 15 : 9 }}>Pay</Text>
    </View>
  );
  return null;
}

// ── Virtual card ───────────────────────────────────────────────────────────────
function VirtualCard({ card, flipped = false, onFlip, interactive = true }) {
  const { C } = useTheme();
  const reduceMotion = useReducedMotion();
  // Responsive: recomputes on rotation instead of using a stale module-level value
  const { width } = useWindowDimensions();
  const CARD_W = Math.min(width - S.gutter * 2, 420);
  const CARD_H = CARD_W * 0.63;

  const flipAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      flipAnim.setValue(flipped ? 1 : 0);
      return;
    }
    Animated.spring(flipAnim, {
      toValue: flipped ? 1 : 0,
      friction: 9, tension: 70, useNativeDriver: true,
    }).start();
  }, [flipped, reduceMotion]);

  const frontRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotate  = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });

  // Opacity trick: guarantees only one face is visible on Android (backfaceVisibility is unreliable)
  const frontOpacity = flipAnim.interpolate({ inputRange: [0.5, 0.501], outputRange: [1, 0], extrapolate: 'clamp' });
  const backOpacity  = flipAnim.interpolate({ inputRange: [0.499, 0.5], outputRange: [0, 1], extrapolate: 'clamp' });

  const last4 = (card.last4 || last4Of(card.number) || '••••').slice(-4).padStart(4, '•');
  // Never show BIN/first digits until biometric reveal — last4 only on the face.
  const groups = ['••••', '••••', '••••', last4];

  const cardType = card.type || detectCardType(card.number);
  const face = CARD_FACE[cardType] || CARD_FACE.CARD;
  // Real CVV is never rendered on the flip face — only after biometric reveal.
  const cvvDots = '•••';
  const faceStyle = [cs.cardFace, { backgroundColor: face, borderColor: INK.inkBorder }];

  return (
    <Pressable
      onPress={onFlip}
      disabled={!interactive}
      accessible={interactive}
      accessibilityRole="button"
      accessibilityLabel={`${cardType === 'CARD' ? 'Card' : cardType} card ending ${last4}`}
      accessibilityHint={flipped ? 'Shows the front of the card' : 'Shows the back of the card'}
      style={[{ width: CARD_W, height: CARD_H }, elevation(C, 2)]}
    >
      {/* Front */}
      <Animated.View style={[...faceStyle, {
        opacity: frontOpacity,
        transform: [{ perspective: 1000 }, { rotateY: frontRotate }],
      }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={cs.chip}><View style={cs.chipInner} /></View>
          <CardBrandMark type={cardType} size="large" />
        </View>
        <View style={{ flex: 1 }} />
        <Text style={cs.cardNum} numberOfLines={1} adjustsFontSizeToFit>{groups.join('  ')}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1, marginRight: S.sm }}>
            <Text style={cs.cardLabel}>Card holder</Text>
            <Text style={cs.cardValue} numberOfLines={1} ellipsizeMode="tail">
              {(card.holderName || '').toUpperCase() || 'YOUR NAME'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={cs.cardLabel}>Expires</Text>
            <Text style={cs.cardValue}>{card.expiry || 'MM/YY'}</Text>
          </View>
        </View>
      </Animated.View>

      {/* Back */}
      <Animated.View style={[...faceStyle, cs.cardBack, {
        opacity: backOpacity,
        transform: [{ perspective: 1000 }, { rotateY: backRotate }],
      }]}>
        <View style={cs.magStripe} />
        <View style={cs.sigStripe}>
          <View style={{ flex: 1, backgroundColor: INK.onInk, borderRadius: 3, height: 30 }} />
          <View style={{ alignItems: 'flex-end', minWidth: 56, paddingLeft: S.sm }}>
            <Text style={cs.cardLabel}>CVV</Text>
            <Text style={cs.cardValue}>{cvvDots}</Text>
          </View>
        </View>
        <Text style={[T.caption, { color: INK.onInk2, marginTop: S.md, paddingHorizontal: S.lg }]}>
          Use Show details to see the CVV.
        </Text>
      </Animated.View>
    </Pressable>
  );
}

// ── Placeholder names for form preview ────────────────────────────────────────
const PLACEHOLDER_NAMES = [
  'RAHUL SHARMA', 'PRIYA PATEL', 'AMIT VERMA', 'NEHA GUPTA',
  'VIJAY KUMAR', 'SUNITA SINGH', 'RAVI MEHTA', 'POOJA NAIR',
];
const RANDOM_NAME = PLACEHOLDER_NAMES[Math.floor(Math.random() * PLACEHOLDER_NAMES.length)];

const CARD_TYPES = [
  { id: 'VISA',       label: 'Visa' },
  { id: 'MASTERCARD', label: 'Mastercard' },
  { id: 'RUPAY',      label: 'RuPay' },
  { id: 'AMEX',       label: 'Amex' },
];

// ── Name validation: letters, spaces, hyphens, apostrophes, dots ──────────────
const NAME_RE = /^[a-zA-Z][a-zA-Z\s'\-\.]{0,25}$/;

// Show/hide toggle that sits inside an Input.
function EyeToggle({ shown, onPress, what }) {
  const { C } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={shown ? `Hide ${what}` : `Show ${what}`}
      style={{ alignItems: 'center', height: HIT, justifyContent: 'center', marginRight: -S.sm, width: HIT }}
    >
      <Ionicons name={shown ? 'eye-outline' : 'eye-off-outline'} size={20} color={C.text2} />
    </TouchableOpacity>
  );
}

// ── Form ───────────────────────────────────────────────────────────────────────
function CardForm({ initialCard, onSave, onCancel, saving = false }) {
  const { C } = useTheme();
  const [holderName, setHolderName] = useState(initialCard?.holderName || '');
  const [cardNumber, setCardNumber] = useState(initialCard?.number || '');
  const [expiry,     setExpiry]     = useState(initialCard?.expiry || '');
  const [cvv,        setCvv]        = useState(initialCard?.cvv || '');
  const [showNum,    setShowNum]    = useState(false);
  const [showCvv,    setShowCvv]    = useState(false);
  const [manualType, setManualType] = useState(initialCard?.type || null);

  const autoType = detectCardType(cardNumber);
  const cardType = manualType || autoType;
  const cvvLen   = cardType === 'AMEX' ? 4 : 3;

  const handleSave = () => {
    const trimmedName = holderName.trim();
    // Name validation: letters, spaces, hyphens, apostrophes only
    if (!trimmedName) {
      Alert.alert('Card holder missing', 'Enter the name printed on the card.'); return;
    }
    if (!NAME_RE.test(trimmedName)) {
      Alert.alert('Check the name', 'Use letters, spaces, hyphens or apostrophes, up to 26 characters.'); return;
    }
    const digits = cardNumber.replace(/\s/g, '');
    if (digits.length < 13 || digits.length > 19) {
      Alert.alert('Check the card number', 'A card number has 13 to 19 digits.'); return;
    }
    if (!luhnValid(digits)) {
      Alert.alert('Check the card number', 'This number is not a valid card number. Check the digits and try again.'); return;
    }
    const [mm, yy] = expiry.split('/');
    const month = parseInt(mm, 10);
    const year  = parseInt(`20${yy}`, 10);
    const now   = new Date();
    if (!mm || !yy || isNaN(month) || isNaN(year) || month < 1 || month > 12 ||
        year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)) {
      Alert.alert('Check the expiry date', 'Enter a future date as MM/YY.'); return;
    }
    // Validate against cvvLen, not a hard-coded 3 — AMEX requires 4 digits
    if (cvv.length < cvvLen) {
      Alert.alert('Check the CVV', `The CVV has ${cvvLen} digits.`); return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSave({
      holderName: trimmedName,
      number: cardNumber,
      expiry, cvv,
      type: cardType,
      id: String(initialCard?.id || `${Date.now()}`),
    });
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: S.gutter, paddingBottom: 120, paddingTop: S.xs }}
      >
        {/* Live preview — non-interactive */}
        <View style={{ alignItems: 'center', marginBottom: S.xl }} pointerEvents="none">
          <VirtualCard
            card={{ holderName, number: cardNumber, expiry, cvv: cvv || '•••', type: cardType }}
            onFlip={() => {}}
            interactive={false}
          />
        </View>

        <FieldLabel>Network</FieldLabel>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.xs, marginBottom: S.lg }}>
          {CARD_TYPES.map(({ id, label }) => (
            <Chip
              key={id}
              label={label}
              selected={cardType === id}
              onPress={() => { Haptics.selectionAsync(); setManualType(id); }}
            />
          ))}
        </View>

        <View style={{ marginBottom: S.md }}>
          <FieldLabel>Card holder</FieldLabel>
          <Input
            placeholder={RANDOM_NAME}
            value={holderName}
            onChangeText={setHolderName}
            autoCapitalize="words"
            maxLength={26}
            returnKeyType="next"
            accessibilityLabel="Card holder"
          />
        </View>

        <View style={{ marginBottom: S.md }}>
          <FieldLabel>Card number</FieldLabel>
          <Input
            placeholder="•••• •••• •••• ••••"
            value={cardNumber}
            onChangeText={v => {
              setCardNumber(formatCardNumber(v));
              // auto-detect type and clear manual selection if user changes network
              if (manualType) setManualType(null);
            }}
            keyboardType="number-pad"
            maxLength={23}
            secureTextEntry={!showNum}
            accessibilityLabel="Card number"
            right={<EyeToggle shown={showNum} onPress={() => setShowNum(v => !v)} what="card number" />}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: S.sm }}>
          <View style={{ flex: 1 }}>
            <FieldLabel>Expiry</FieldLabel>
            <Input
              placeholder="MM/YY"
              value={expiry}
              onChangeText={v => setExpiry(formatExpiry(v))}
              keyboardType="number-pad"
              maxLength={5}
              accessibilityLabel="Expiry, month and year"
            />
          </View>
          <View style={{ flex: 1 }}>
            <FieldLabel>{`CVV (${cvvLen} digits)`}</FieldLabel>
            <Input
              placeholder={'•'.repeat(cvvLen)}
              value={cvv}
              onChangeText={v => setCvv(v.replace(/\D/g, '').slice(0, cvvLen))}
              keyboardType="number-pad"
              maxLength={cvvLen}
              secureTextEntry={!showCvv}
              accessibilityLabel="CVV"
              right={<EyeToggle shown={showCvv} onPress={() => setShowCvv(v => !v)} what="CVV" />}
            />
          </View>
        </View>

        <Text style={[T.caption, { color: C.text2, marginTop: S.md }]}>
          The number and CVV are stored in this device's secure storage.
        </Text>

        <Button
          label={initialCard ? 'Save changes' : 'Save card'}
          onPress={handleSave}
          loading={saving}
          style={{ marginTop: S.xl }}
        />

        {onCancel && (
          <Button label="Cancel" variant="secondary" onPress={onCancel} style={{ marginTop: S.sm }} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ── Biometric / device-credential gate ────────────────────────────────────────
async function authenticateForCards(promptMessage = 'Verify your identity to access card details') {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware && !isEnrolled) {
      Alert.alert(
        'Screen lock required',
        'Set up a device PIN, fingerprint, or Face ID to view or edit card details.',
      );
      return false;
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      fallbackLabel: 'Use device passcode',
      disableDeviceFallback: false,
      biometricsSecurityLevel: 'strong',
    });
    if (!result.success) {
      if (result.error && result.error !== 'user_cancel' && result.error !== 'system_cancel') {
        Alert.alert('Authentication failed', 'Could not verify your identity. Try again.');
      }
      return false;
    }
    return true;
  } catch {
    Alert.alert('Authentication failed', 'Could not verify your identity. Try again.');
    return false;
  }
}

// ── Clipboard helper (auto-clears sensitive data) ──────────────────────────────
let clipboardClearTimer = null;
function copyToClipboard(label, value) {
  try {
    const text = value || '';
    Clipboard.setString(text);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (clipboardClearTimer) clearTimeout(clipboardClearTimer);
    clipboardClearTimer = setTimeout(() => {
      try { Clipboard.setString(''); } catch {}
      clipboardClearTimer = null;
    }, CLIPBOARD_CLEAR_MS);
    Alert.alert('Copied', `${label} copied. The clipboard clears in ${CLIPBOARD_CLEAR_MS / 1000} seconds.`);
  } catch {}
}

// ── Shared layout pieces ──────────────────────────────────────────────────────
function Group({ children, style }) {
  const { C } = useTheme();
  return (
    <View style={[{ backgroundColor: C.card, borderColor: C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' }, elevation(C), style]}>
      {children}
    </View>
  );
}

function Divider({ inset = S.md }) {
  const { C } = useTheme();
  return <View style={{ backgroundColor: C.divider, height: StyleSheet.hairlineWidth, marginLeft: inset }} />;
}

// One detail line. Masked until revealed; a copy button appears once revealed.
function DetailRow({ label, value, copyValue, revealed, mono }) {
  const { C } = useTheme();
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', minHeight: 60, paddingLeft: S.md, paddingRight: revealed ? S.xxs : S.md }}>
      <View style={{ flex: 1, paddingVertical: S.xs }}>
        <Text style={[T.caption, { color: C.text2 }]}>{label}</Text>
        <Text
          selectable={false}
          numberOfLines={1}
          style={[T.bodyStrong, { color: C.text1, marginTop: 2 }, mono && { fontVariant: ['tabular-nums'], letterSpacing: 0.5 }]}
        >
          {value}
        </Text>
      </View>
      {revealed && !!copyValue && (
        <TouchableOpacity
          onPress={() => copyToClipboard(label, copyValue)}
          accessibilityRole="button"
          accessibilityLabel={`Copy ${label.toLowerCase()}`}
          style={{ alignItems: 'center', height: HIT, justifyContent: 'center', width: HIT }}
        >
          <Ionicons name="copy-outline" size={18} color={C.text2} />
        </TouchableOpacity>
      )}
    </View>
  );
}

// Countdown line shown while details are visible. Fires onHide at zero.
function RevealTimer({ onHide }) {
  const { C } = useTheme();
  const [countdown, setCountdown] = useState(REVEAL_TTL_SEC);
  const onHideRef = useRef(onHide);
  onHideRef.current = onHide;

  useEffect(() => {
    const timer = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (countdown === 0) onHideRef.current();
  }, [countdown]);

  return (
    <View style={{ paddingHorizontal: S.md, paddingVertical: S.sm }}>
      <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'] }]}>Hides in {countdown} s</Text>
      <View style={{ backgroundColor: C.cardInner, borderRadius: 2, height: 3, marginTop: S.xs, overflow: 'hidden' }}>
        <View style={{ backgroundColor: C.text3, height: 3, width: `${(countdown / REVEAL_TTL_SEC) * 100}%` }} />
      </View>
    </View>
  );
}

function ActionRow({ label, icon, onPress, destructive, disabled }) {
  const { C } = useTheme();
  const color = destructive ? C.expense : C.text1;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      activeOpacity={0.6}
      style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 52, opacity: disabled ? 0.5 : 1, paddingHorizontal: S.md }}
    >
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[T.body, { color, flex: 1 }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ── Main CardScreen ────────────────────────────────────────────────────────────
export default function CardScreen() {
  const { C } = useTheme();
  const isFocused = useIsFocused();
  const [cards,       setCards]       = useState([]);
  const [activeIdx,   setActiveIdx]   = useState(0);
  const [editing,     setEditing]     = useState(false);
  const [adding,      setAdding]      = useState(false);
  const [flipped,     setFlipped]     = useState(false);
  const [loaded,      setLoaded]      = useState(false);
  const [revealed,    setRevealed]    = useState(false);
  const [secrets,     setSecrets]     = useState(null); // ephemeral PAN/CVV after auth
  const [editDraft,   setEditDraft]   = useState(null); // full card only while editing
  const [authLoading, setAuthLoading] = useState(false);
  const [saving,      setSaving]      = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const clearSecrets = useCallback(() => {
    setSecrets(null);
    setRevealed(false);
  }, []);
  const authLoadingRef = useRef(false);

  useEffect(() => { loadCards(); }, []);
  useEffect(() => { clearSecrets(); setFlipped(false); }, [activeIdx, clearSecrets]);

  // Hide revealed card details when leaving the tab. Screenshot blocking is
  // app-wide (FLAG_SECURE in MainActivity + App.js) and must never be lifted
  // here: allowScreenCaptureAsync() clears FLAG_SECURE for the whole app.
  useEffect(() => {
    if (!isFocused) {
      clearSecrets();
      setFlipped(false);
    }
  }, [isFocused, clearSecrets]);

  // Auto-hide secrets when app backgrounds — but NOT during biometric prompt
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && !authLoadingRef.current) {
        clearSecrets();
        setFlipped(false);
      }
    });
    return () => sub.remove();
  }, [clearSecrets]);

  const loadCards = async () => {
    try {
      const data = await loadCardMeta();
      setCards(data);
    } catch {}
    setLoaded(true);
    Animated.timing(fadeAnim, { toValue: 1, duration: 240, useNativeDriver: true }).start();
  };

  const handleSave = async (card) => {
    if (saving) return;
    setSaving(true);
    const wasEditing = editing;
    const prevCount = cards.length;
    try {
      const excludeId = wasEditing ? card.id : null;
      if (await isDuplicateNumber(card.number, excludeId, cards)) {
        Alert.alert('Card already saved', 'This card number is already in your cards.');
        setSaving(false);
        return;
      }
      const entry = await upsertCard({
        ...card,
        number: digitsOnly(card.number),
        cvv: digitsOnly(card.cvv),
      });
      setCards((prev) => {
        const idx = prev.findIndex((c) => c.id === entry.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = entry;
          return next;
        }
        return [...prev, entry];
      });
      if (!wasEditing) setActiveIdx(prevCount);
      setEditing(false);
      setAdding(false);
      setEditDraft(null);
      setFlipped(false);
      clearSecrets();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert('Could not save the card', 'Nothing was changed. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    const idxToDelete = activeIdx;
    const cardName = cards[idxToDelete]?.holderName || 'this card';
    Alert.alert('Remove card?', `Remove the card for ${cardName} from this device?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          setAuthLoading(true);
          authLoadingRef.current = true;
          const ok = await authenticateForCards('Verify to remove this card');
          authLoadingRef.current = false;
          setAuthLoading(false);
          if (!ok) return;
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          try {
            const next = await deleteOneCard(cards, idxToDelete);
            setCards(next);
            setActiveIdx(Math.max(0, idxToDelete - 1));
            setFlipped(false);
            clearSecrets();
          } catch {
            Alert.alert('Could not remove the card', 'The card is still saved. Try again.');
          }
        },
      },
    ]);
  };

  const openRepairForm = (current) => {
    setEditDraft({
      ...current,
      id: normId(current.id),
      number: '',
      cvv: '',
    });
    clearSecrets();
    setFlipped(false);
    setEditing(true);
    setAdding(false);
  };

  const handleReveal = async () => {
    if (revealed) { clearSecrets(); return; }
    const current = cards[activeIdx];
    if (!current) return;
    setAuthLoading(true);
    authLoadingRef.current = true;
    const ok = await authenticateForCards('Verify your identity to view card details');
    if (!ok) {
      authLoadingRef.current = false;
      setAuthLoading(false);
      return;
    }
    try {
      const sec = await readSecure(current.id);
      if (!sec.number && !sec.cvv) {
        // Broken older save — open form immediately so user can restore secrets
        openRepairForm(current);
        Alert.alert(
          'Re-enter card details',
          'This card was saved without its number in secure storage. Enter the card number and CVV, then save.',
        );
        return;
      }
      setSecrets(sec);
      setRevealed(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert('Could not show card details', e?.message || 'Try again.');
    } finally {
      authLoadingRef.current = false;
      setAuthLoading(false);
    }
  };

  const handleEdit = async () => {
    const current = cards[activeIdx];
    if (!current) return;
    setAuthLoading(true);
    authLoadingRef.current = true;
    const ok = await authenticateForCards('Verify your identity to edit this card');
    if (!ok) {
      authLoadingRef.current = false;
      setAuthLoading(false);
      return;
    }
    try {
      const sec = await readSecure(current.id);
      if (!sec.number) {
        openRepairForm(current);
        Alert.alert(
          'Re-enter card details',
          'The card number was missing from secure storage. Enter the card number and CVV, then save.',
        );
        return;
      }
      setEditDraft({
        ...current,
        id: normId(current.id),
        number: formatCardNumber(sec.number),
        cvv: sec.cvv || '',
      });
      clearSecrets();
      setFlipped(false);
      setEditing(true);
      setAdding(false);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {
      Alert.alert('Could not open the card', e?.message || 'Try again.');
    } finally {
      authLoadingRef.current = false;
      setAuthLoading(false);
    }
  };

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const showForm = adding || (cards.length === 0 && !editing) || editing;
  const card = cards[activeIdx];
  if (!showForm && !card) return null;

  const isOpen = revealed && !!secrets;
  const formTitle = editing ? 'Edit card' : cards.length === 0 ? 'Add your first card' : 'Add card';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <MeshBackground blobs="cards" isDark={C.isDark} />

      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: S.gutter, paddingTop: S.xs }}>
        <Text accessibilityRole="header" style={[T.title, { color: C.text1 }]}>{showForm ? formTitle : 'Cards'}</Text>
        {!showForm && (
          <TouchableOpacity
            onPress={() => { setAdding(true); setEditing(false); setEditDraft(null); setFlipped(false); clearSecrets(); }}
            accessibilityRole="button"
            accessibilityLabel="Add card"
            hitSlop={hitSlop}
            style={{ alignItems: 'center', flexDirection: 'row', gap: S.xxs, justifyContent: 'center', minHeight: HIT, paddingHorizontal: S.xxs }}
          >
            <Ionicons name="add" size={20} color={C.accent} />
            <Text style={[T.bodyStrong, { color: C.accent }]}>Add card</Text>
          </TouchableOpacity>
        )}
      </View>

      <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
        {showForm ? (
          <CardForm
            initialCard={editing ? editDraft : null}
            onSave={handleSave}
            onCancel={cards.length > 0 ? () => { setEditing(false); setAdding(false); setEditDraft(null); } : null}
            saving={saving}
          />
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120, paddingHorizontal: S.gutter, paddingTop: S.sm }}>

            <View style={{ alignItems: 'center' }}>
              <VirtualCard
                key={card.id}
                card={card}
                flipped={flipped}
                onFlip={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setFlipped((v) => !v);
                  clearSecrets();
                }}
              />
            </View>

            <Button
              label={isOpen ? 'Hide details' : 'Show details'}
              icon={isOpen ? 'eye-off-outline' : 'finger-print'}
              variant={isOpen ? 'secondary' : 'primary'}
              onPress={handleReveal}
              loading={authLoading}
              accessibilityHint={isOpen ? undefined : 'Asks for your fingerprint or device PIN'}
              style={{ marginTop: S.xl }}
            />

            <Group style={{ marginTop: S.md }}>
              <DetailRow
                label="Card number"
                value={isOpen ? (formatCardNumber(secrets.number) || '—') : `•••• ${card.last4 || '••••'}`}
                copyValue={isOpen ? digitsOnly(secrets.number) : ''}
                revealed={isOpen}
                mono
              />
              <Divider />
              <DetailRow label="Card holder" value={card.holderName || '—'} copyValue={card.holderName || ''} revealed={isOpen} />
              <Divider />
              <View style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1 }}>
                  <DetailRow label="Expires" value={card.expiry || '—'} copyValue={card.expiry || ''} revealed={isOpen} mono />
                </View>
                <View style={{ backgroundColor: C.divider, width: StyleSheet.hairlineWidth }} />
                <View style={{ flex: 1 }}>
                  <DetailRow label="CVV" value={isOpen ? (secrets.cvv || '—') : '•••'} copyValue={isOpen ? (secrets.cvv || '') : ''} revealed={isOpen} mono />
                </View>
              </View>
              {isOpen && (
                <>
                  <Divider inset={0} />
                  <RevealTimer key={card.id} onHide={clearSecrets} />
                </>
              )}
            </Group>

            <Group style={{ marginTop: S.md }}>
              <ActionRow label="Edit card" icon="create-outline" onPress={handleEdit} disabled={authLoading} />
              <Divider inset={S.md + 20 + S.sm} />
              <ActionRow label="Remove card" icon="trash-outline" onPress={handleDelete} disabled={authLoading} destructive />
            </Group>

            <View style={{ flexDirection: 'row', gap: S.xs, marginTop: S.md, paddingHorizontal: S.xxs }}>
              <Ionicons name="lock-closed-outline" size={14} color={C.text2} style={{ marginTop: 2 }} />
              <Text style={[T.caption, { color: C.text2, flex: 1 }]}>
                Card numbers stay in this device's secure storage. Viewing or changing them needs your fingerprint or device PIN. Screenshots are blocked, and copied details clear from the clipboard after {CLIPBOARD_CLEAR_MS / 1000} seconds.
              </Text>
            </View>

            {cards.length > 1 && (
              <>
                <Text accessibilityRole="header" style={[T.headline, { color: C.text1, marginBottom: S.xs, marginTop: S.xxl }]}>
                  All cards
                </Text>
                <Group>
                  {cards.map((c, i) => {
                    const cType = c.type || 'CARD';
                    const selected = i === activeIdx;
                    return (
                      <View key={c.id}>
                        {i > 0 && <Divider inset={S.md + 40 + S.sm} />}
                        <TouchableOpacity
                          onPress={() => { Haptics.selectionAsync(); setActiveIdx(i); setFlipped(false); }}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={`${c.holderName || 'Card'}, ending ${c.last4 || 'unknown'}, expires ${c.expiry || 'unknown'}`}
                          activeOpacity={0.6}
                          style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 60, paddingHorizontal: S.md }}
                        >
                          <View style={{ alignItems: 'center', backgroundColor: CARD_FACE[cType] || CARD_FACE.CARD, borderRadius: 4, height: 26, justifyContent: 'center', width: 40 }}>
                            <CardBrandMark type={cType} size="small" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[T.bodyStrong, { color: C.text1 }]} numberOfLines={1}>{c.holderName || '—'}</Text>
                            <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'], marginTop: 1 }]}>
                              Ending {c.last4 || '••••'}, expires {c.expiry || '—'}
                            </Text>
                          </View>
                          {selected && <Ionicons name="checkmark" size={20} color={C.accent} />}
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </Group>
              </>
            )}
          </ScrollView>
        )}
      </Animated.View>
    </SafeAreaView>
  );
}

// ── Styles (card artwork only; fixed in both themes) ──────────────────────────
const cs = StyleSheet.create({
  cardFace: {
    position: 'absolute', width: '100%', height: '100%',
    borderRadius: R.lg - 6, borderWidth: StyleSheet.hairlineWidth,
    padding: S.lg, backfaceVisibility: 'hidden', overflow: 'hidden',
  },
  cardBack: { justifyContent: 'flex-start' },
  chip: {
    width: 40, height: 30, borderRadius: 6,
    backgroundColor: '#C9A94E', overflow: 'hidden', justifyContent: 'center',
  },
  chipInner: {
    width: '100%', height: '40%', backgroundColor: 'rgba(0,0,0,0.16)',
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(0,0,0,0.08)',
  },
  cardNum: {
    color: INK.onInk, fontSize: 19, fontFamily: Font.medium,
    letterSpacing: 2, marginBottom: S.md, fontVariant: ['tabular-nums'],
  },
  cardLabel: { color: INK.onInk2, fontSize: 11, fontFamily: Font.regular, marginBottom: 2 },
  cardValue: { color: INK.onInk, fontSize: 14, fontFamily: Font.medium, letterSpacing: 0.5, fontVariant: ['tabular-nums'] },
  magStripe: { height: 44, backgroundColor: '#0A0B0E', marginHorizontal: -S.lg, marginTop: -S.lg, marginBottom: S.md },
  sigStripe: { flexDirection: 'row', alignItems: 'center' },
});
