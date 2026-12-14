import React, { useRef, useState } from 'react';
import { Animated, Dimensions, ScrollView, Text, View } from 'react-native';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestNotificationPermission, setNotificationsEnabled } from './NotificationService';
import { useTheme } from './ThemeContext';
import { CURRENCIES, ensureCurrencyPersisted, formatMoney, getCurrencyInfo, parseAmount, useCurrency } from './CurrencyContext';
import { T } from './Typography';
import { S } from './Tokens';
import { Button, Chip, FieldLabel, Input } from './Sheet';

const { width } = Dimensions.get('window');
const ONBOARDING_KEY = 'onboardingDone';
const BUDGET_KEY = 'monthlyBudget';

const SLIDES = [
  {
    title: 'Your money stays on your phone.',
    body: 'No account, no cloud, no ads. Everything is stored on this phone and works offline.',
  },
  {
    title: "What's your monthly budget?",
    body: 'Thunder Wallet shows how much is left each day, so staying under it is easy.',
  },
  {
    title: 'Back up your data',
    body: 'Your entries exist only on this phone. Use Settings, then Back up, regularly and before every update so you never lose them.',
  },
  {
    title: "You're all set.",
    body: 'Add your first income to see your balance. It takes about 10 seconds.',
  },
];

export default function OnboardingScreen({ onDone }) {
  const { C } = useTheme();
  const [step, setStep] = useState(0);
  const { code: currencyCode, symbol: currencySymbol, setCurrency } = useCurrency();
  const [budget, setBudget] = useState(() => String(getCurrencyInfo(currencyCode).presets[2]));
  const budgetPresets = getCurrencyInfo(currencyCode).presets;

  const selectCurrency = (code) => {
    if (code === currencyCode) return;
    Haptics.selectionAsync();
    // If the budget is still an untouched suggestion, swap in the new currency's
    // suggestion; a typed custom value is left exactly as entered.
    if (budgetPresets.map(String).includes(budget)) setBudget(String(getCurrencyInfo(code).presets[2]));
    setCurrency(code).catch(() => {});
  };
  const [notifGranted, setNotifGranted] = useState(false);
  const slideAnim = useRef(new Animated.Value(0)).current;

  const goNext = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (step === 1) {
      const b = parseAmount(budget);
      const val = Number.isFinite(b) && b > 0 ? b : getCurrencyInfo(currencyCode).presets[2];
      await AsyncStorage.setItem(BUDGET_KEY, String(val));
      await ensureCurrencyPersisted();
    }
    if (step === SLIDES.length - 1) {
      await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
      onDone();
      return;
    }
    Animated.timing(slideAnim, {
      toValue: -(step + 1) * width,
      duration: 320,
      useNativeDriver: true,
    }).start(() => setStep((s) => s + 1));
  };

  const handleNotifToggle = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const granted = await requestNotificationPermission();
    if (granted) {
      await setNotificationsEnabled(true);
      setNotifGranted(true);
    }
  };

  const last = step === SLIDES.length - 1;

  return (
    <SafeAreaView style={{ backgroundColor: C.bg, flex: 1, paddingBottom: S.lg, paddingHorizontal: S.xl }}>
      <View
        accessible
        accessibilityLabel={`Step ${step + 1} of ${SLIDES.length}`}
        style={{ flexDirection: 'row', gap: S.xxs, paddingTop: S.lg }}
      >
        {SLIDES.map((_, i) => (
          <View
            key={i}
            style={{ backgroundColor: i <= step ? C.accentFill : C.cardInner, borderRadius: 2, flex: 1, height: 4 }}
          />
        ))}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: S.xl }}
      >
        <Reanimated.View key={step} entering={FadeIn.duration(240)}>
          <Text accessibilityRole="header" style={[T.title, { color: C.text1, fontSize: 32, lineHeight: 38 }]}>
            {SLIDES[step].title}
          </Text>
          <Text style={[T.body, { color: C.text2, fontSize: 17, lineHeight: 25, marginTop: S.sm }]}>
            {SLIDES[step].body}
          </Text>

          {step === 1 && (
            <View style={{ marginTop: S.xxl }}>
              <FieldLabel>Currency</FieldLabel>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: S.xs, paddingVertical: S.xxs }}
              >
                {CURRENCIES.map((c) => (
                  <Chip
                    key={c.code}
                    label={`${c.symbol} ${c.code}`}
                    accessibilityLabel={`${c.name}, ${c.code}`}
                    selected={c.code === currencyCode}
                    onPress={() => selectCurrency(c.code)}
                  />
                ))}
              </ScrollView>

              <View style={{ marginTop: S.lg }}>
                <FieldLabel>Monthly budget</FieldLabel>
                <Input
                  large
                  prefix={currencySymbol}
                  value={budget}
                  onChangeText={setBudget}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  accessibilityLabel="Monthly budget"
                />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.xs, marginTop: S.sm }}>
                {budgetPresets.map((p) => (
                  <Chip
                    key={p}
                    label={formatMoney(p, { code: currencyCode, compact: true })}
                    selected={budget === String(p)}
                    onPress={() => { Haptics.selectionAsync(); setBudget(String(p)); }}
                  />
                ))}
              </View>
            </View>
          )}

          {step === 2 && (
            notifGranted ? (
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.xs, marginTop: S.xxl, minHeight: 52 }}>
                <Ionicons name="checkmark-circle" size={20} color={C.income} />
                <Text style={[T.bodyStrong, { color: C.text1 }]}>The 9 PM daily summary is on.</Text>
              </View>
            ) : (
              <Button
                label="Turn on the 9 PM daily summary"
                icon="notifications-outline"
                variant="secondary"
                onPress={handleNotifToggle}
                style={{ marginTop: S.xxl }}
              />
            )
          )}
        </Reanimated.View>
      </ScrollView>

      <Button label={last ? 'Get started' : 'Continue'} onPress={goNext} />
    </SafeAreaView>
  );
}
