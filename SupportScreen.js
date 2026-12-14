import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from './ThemeContext';
import { T } from './Typography';
import { HIT, R, S } from './Tokens';
import MeshBackground from './MeshBackground';
import { DONATION_DISPLAY_URL, donationErrorMessage, openDonationPage } from './SupportLink';

// Buy Me a Coffee brand colours: the signature yellow button with dark ink.
const BMC_YELLOW = '#FFDD00';
const BMC_INK = '#0D0C22';

export const SUPPORT_NOTE = 'Optional support. Every contribution helps us improve Thunder Wallet.';

// Full-screen support page opened from Settings → About. It only links out to the
// provider's hosted checkout; nothing is paid, stored or sent from inside the app.
export default function SupportModal({ visible, onClose }) {
  const { C } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 720 || width < 360 || fontScale > 1.3;
  const hero = compact ? 56 : 64;
  const [opening, setOpening] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!visible) setOpening(false);
  }, [visible]);

  const handleClose = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose?.();
  };

  const handleSupport = async () => {
    if (opening) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setOpening(true);
    const result = await openDonationPage();
    if (mountedRef.current) setOpening(false);
    if (!result.ok) {
      const { title, message } = donationErrorMessage(result.reason);
      Alert.alert(title, message);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
          <MeshBackground blobs="cards" isDark={C.isDark} />

          <View style={{ alignItems: 'flex-end', paddingHorizontal: S.xs, paddingTop: S.xxs }}>
            <TouchableOpacity
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              accessibilityHint="Returns to Settings"
              style={{ alignItems: 'center', height: HIT, justifyContent: 'center', width: HIT }}
            >
              <Ionicons name="close" size={24} color={C.text2} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingBottom: S.xl, paddingHorizontal: S.gutter, paddingTop: S.xxs }}
          >
            <View style={{ alignSelf: 'center', maxWidth: 440, width: '100%' }}>

              {/* App icon */}
              <Image
                source={require('./assets/logo.png')}
                style={{ alignSelf: 'center', borderRadius: hero * 0.24, height: hero, marginBottom: compact ? S.md : S.lg, width: hero }}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
                importantForAccessibility="no"
              />

              <Text accessibilityRole="header" style={[T.title, { color: C.text1, textAlign: 'center' }]}>
                Support Thunder Wallet
              </Text>
              <Text style={[T.body, { color: C.text2, lineHeight: 23, marginTop: S.sm, textAlign: 'center' }]}>
                Thank you for using Thunder Wallet. It's free, has no ads and keeps your data on your phone. If it makes managing money a little easier, you can support it with a coffee. Support pays for new features, fixes and updates.
              </Text>

              {/* ── Buy Me a Coffee ── */}
              <TouchableOpacity
                onPress={handleSupport}
                disabled={opening}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Buy Me a Coffee"
                accessibilityHint="Opens buymeacoffee.com in your browser"
                accessibilityState={{ busy: opening, disabled: opening }}
                style={{
                  alignItems: 'center',
                  backgroundColor: BMC_YELLOW,
                  borderRadius: R.md,
                  flexDirection: 'row',
                  gap: S.xs,
                  justifyContent: 'center',
                  marginTop: compact ? S.xl : S.xxl,
                  minHeight: 56,
                  opacity: opening ? 0.8 : 1,
                  paddingHorizontal: S.lg,
                }}
              >
                {opening
                  ? <ActivityIndicator color={BMC_INK} />
                  : <Ionicons name="cafe" size={22} color={BMC_INK} />}
                <Text style={[T.headline, { color: BMC_INK }]}>
                  {opening ? 'Opening…' : 'Buy Me a Coffee'}
                </Text>
              </TouchableOpacity>

              <Text style={[T.caption, { color: C.text2, marginTop: S.xs, textAlign: 'center' }]}>
                Opens buymeacoffee.com in your browser
              </Text>

              {/* ── Notes ── */}
              <View style={{ backgroundColor: C.divider, height: StyleSheet.hairlineWidth, marginVertical: S.xl }} />

              <Text style={[T.caption, { color: C.text2, textAlign: 'center' }]}>
                {SUPPORT_NOTE}
              </Text>
              <Text style={[T.caption, { color: C.text2, marginTop: S.xs, textAlign: 'center' }]}>
                Checkout is hosted securely by Buy Me a Coffee. Thunder Wallet never sees your payment details and shares no wallet data.
              </Text>
              <Text
                selectable
                accessibilityLabel={`Support page address: ${DONATION_DISPLAY_URL}`}
                style={[T.label, { color: C.text1, marginTop: S.xs, textAlign: 'center' }]}
              >
                {DONATION_DISPLAY_URL}
              </Text>

              <TouchableOpacity
                onPress={handleClose}
                activeOpacity={0.65}
                accessibilityRole="button"
                accessibilityLabel="Maybe later"
                accessibilityHint="Returns to Settings"
                style={{ alignItems: 'center', justifyContent: 'center', marginTop: S.md, minHeight: HIT }}
              >
                <Text style={[T.bodyStrong, { color: C.text2 }]}>Maybe later</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
