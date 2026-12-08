import * as React from 'react';
import { View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { ThemeProvider } from './ThemeContext';
import { CurrencyProvider, loadCurrency } from './CurrencyContext';
import MainApp from './MainApp';
import OnboardingScreen from './OnboardingScreen';
import PinScreen, { PIN_ENABLED_KEY } from './PinScreen';
import SplashScreen, { SPLASH_BG } from './SplashScreen';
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
              <MainApp />
            </NavigationContainer>
          </CurrencyProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: SPLASH_BG }}>
      {content}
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
