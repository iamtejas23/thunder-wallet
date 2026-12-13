import * as React from 'react';
import { AppState, Modal, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import * as ScreenCapture from 'expo-screen-capture';
import { ThemeProvider } from './ThemeContext';
import { CurrencyProvider, loadCurrency } from './CurrencyContext';
import MainApp from './MainApp';
import OnboardingScreen from './OnboardingScreen';
import PinScreen, { PIN_ENABLED_KEY } from './PinScreen';
import SplashScreen, { SPLASH_BG } from './SplashScreen';
import { shouldRelock } from './AppLock';
import { monoNow } from './PinLockout';
import {
  DMSans_100Thin,
  DMSans_300Light,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
  DMSans_900Black,
} from './Typography';

const ONBOARDING_KEY = 'onboardingDone';

// ── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  const [ready, setReady] = React.useState(false);
  const [showOnboarding, setShowOnboarding] = React.useState(false);
  const [showPin, setShowPin] = React.useState(false);
  const [pinUnlocked, setPinUnlocked] = React.useState(false);
  // Re-lock after time in the background (PIN shown over the still-mounted app).
  const [relocked, setRelocked] = React.useState(false);
  const hiddenRef = React.useRef(null);
  const pinEnabledRef = React.useRef(false);
  const inMainAppRef = React.useRef(false);
  // 'show' → splash only; 'exiting' → app mounted under the fading splash; 'done'
  const [splashPhase, setSplashPhase] = React.useState('show');

  const [fontsLoaded] = useFonts({
    DMSans_100Thin,
    DMSans_300Light,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSans_800ExtraBold,
    DMSans_900Black,
  });

  React.useEffect(() => {
    (async () => {
      try {
        const [onboarded, pinEnabled] = await Promise.all([
          AsyncStorage.getItem(ONBOARDING_KEY),
          AsyncStorage.getItem(PIN_ENABLED_KEY),
          loadCurrency(),
        ]);
        if (!onboarded) setShowOnboarding(true);
        else if (pinEnabled === 'true') setShowPin(true);
      } catch {}
      // No artificial delay: the splash stays only until startup work is done
      // (plus a short minimum inside SplashScreen so the intro can read).
      setReady(true);
    })();
  }, []);

  // Keep FLAG_SECURE on for the whole app. Holding an app-level key means no
  // screen can lift it via allowScreenCaptureAsync(); this is never released.
  React.useEffect(() => {
    ScreenCapture.preventScreenCaptureAsync('app').catch(() => {});
  }, []);

  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        if (!hiddenRef.current) hiddenRef.current = { wall: Date.now(), mono: monoNow() };
        // Read now (while hidden) so the decision on return is synchronous.
        AsyncStorage.getItem(PIN_ENABLED_KEY)
          .then((v) => { pinEnabledRef.current = v === 'true'; })
          .catch(() => {});
        return;
      }
      if (state !== 'active') return;
      const hidden = hiddenRef.current;
      hiddenRef.current = null;
      if (!hidden || !inMainAppRef.current || !pinEnabledRef.current) return;
      if (shouldRelock({ hiddenAtWall: hidden.wall, hiddenAtMono: hidden.mono, nowWall: Date.now(), nowMono: monoNow() })) {
        setRelocked(true);
      }
    });
    return () => sub.remove();
  }, []);

  const appReady = ready && fontsLoaded;
  const onSplashExitStart = React.useCallback(() => setSplashPhase('exiting'), []);
  const onSplashFinish = React.useCallback(() => setSplashPhase('done'), []);

  // The app mounts underneath the splash as it starts fading out.
  let content = null;
  if (!appReady || splashPhase === 'show') {
    content = null;
  } else if (showOnboarding) {
    content = (
      <SafeAreaProvider>
        <CurrencyProvider>
          <OnboardingScreen
            onDone={async () => {
              const pinEnabled = await AsyncStorage.getItem(PIN_ENABLED_KEY);
              setShowOnboarding(false);
              if (pinEnabled === 'true') setShowPin(true);
            }}
          />
        </CurrencyProvider>
      </SafeAreaProvider>
    );
  } else if (showPin && !pinUnlocked) {
    content = (
      <SafeAreaProvider>
        <PinScreen mode="check" onSuccess={() => setPinUnlocked(true)} />
      </SafeAreaProvider>
    );
  } else {
    content = (
      <SafeAreaProvider>
        <ThemeProvider>
          <CurrencyProvider>
            <NavigationContainer>
              <MainApp locked={relocked} />
            </NavigationContainer>
          </CurrencyProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  const inMainApp = appReady && splashPhase !== 'show' && !showOnboarding && !(showPin && !pinUnlocked);
  inMainAppRef.current = inMainApp;

  return (
    <View style={{ flex: 1, backgroundColor: SPLASH_BG }}>
      {content}
      {inMainApp && relocked && (
        // A Modal sits above any modal the app already had open; back cannot dismiss it.
        <Modal visible animationType="none" onRequestClose={() => {}}>
          <SafeAreaProvider>
            <PinScreen mode="check" onSuccess={() => setRelocked(false)} />
          </SafeAreaProvider>
        </Modal>
      )}
      {splashPhase !== 'done' && (
        <SplashScreen
          ready={appReady}
          fontsLoaded={fontsLoaded}
          onExitStart={onSplashExitStart}
          onFinish={onSplashFinish}
        />
      )}
    </View>
  );
}
