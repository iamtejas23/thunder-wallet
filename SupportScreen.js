import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from './ThemeContext';
import MeshBackground from './MeshBackground';
import { DONATION_DISPLAY_URL, donationErrorMessage, openDonationPage } from './SupportLink';

// Buy Me a Coffee brand colours: the signature yellow button with dark ink.
const BMC_YELLOW = '#FFDD00';
const BMC_INK = '#0D0C22';
const HEART = '#F472B6';

export const SUPPORT_NOTE = 'Optional support. Every contribution helps us improve Thunder Wallet.';

const PERKS = [
  { icon: 'sparkles', tone: 'purple', text: 'New features' },
  { icon: 'construct', tone: 'blue', text: 'Fixes & updates' },
  { icon: 'shield-checkmark', tone: 'income', text: 'No ads, ever' },
];

// Full-screen support page opened from Settings → About. It only links out to the
// provider's hosted checkout; nothing is paid, stored or sent from inside the app.
export default function SupportModal({ visible, onClose }) {
  const { C } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 720 || width < 360 || fontScale > 1.3;
  const hero = compact ? 68 : 84;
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

          <View style={{ alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 8 }}>
            <TouchableOpacity
              onPress={handleClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
              accessibilityHint="Returns to Settings"
            >
              <View style={{ alignItems: 'center', backgroundColor: C.cardInner, borderColor: C.border, borderRadius: 18, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 }}>
                <Ionicons name="close" size={18} color={C.text2} />
              </View>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingBottom: 24, paddingHorizontal: 20, paddingTop: 4 }}
          >
            <View style={{ alignSelf: 'center', maxWidth: 440, width: '100%' }}>

              {/* ── Hero: app icon with a heart ── */}
              <View style={{ alignSelf: 'center', marginBottom: compact ? 18 : 24 }} importantForAccessibility="no-hide-descendants">
                <View style={{ alignItems: 'center', backgroundColor: C.card, borderColor: C.border, borderRadius: hero * 0.3, borderWidth: 1, height: hero, justifyContent: 'center', width: hero }}>
                  <Image source={require('./assets/logo.png')} style={{ borderRadius: hero * 0.22, height: hero * 0.74, width: hero * 0.74 }} resizeMode="cover" />
                </View>
                <View style={{ alignItems: 'center', backgroundColor: HEART, borderColor: C.bg, borderRadius: 16, borderWidth: 3, bottom: -6, height: 32, justifyContent: 'center', position: 'absolute', right: -6, width: 32 }}>
                  <Ionicons name="heart" size={14} color="#fff" />
                </View>
              </View>

              {/* ── Thank-you message ── */}
              <Text accessibilityRole="header" style={{ color: C.text1, fontSize: compact ? 26 : 30, fontFamily: 'DMSans_900Black', letterSpacing: -0.5, textAlign: 'center' }}>
                Support Thunder Wallet
              </Text>
              <Text style={{ color: C.text2, fontSize: 15, fontFamily: 'DMSans_500Medium', lineHeight: 23, marginTop: 10, textAlign: 'center' }}>
                Thank you for using Thunder Wallet! It's free, has no ads and keeps your data on your phone. If it makes managing money a little easier, you can support us with a coffee. Every supporter is truly appreciated.
              </Text>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: compact ? 16 : 20 }}>
                {PERKS.map((perk) => (
                  <View
                    key={perk.text}
                    style={{ alignItems: 'center', backgroundColor: C[`${perk.tone}Bg`], borderRadius: 20, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 7 }}
                  >
                    <Ionicons name={perk.icon} size={13} color={C[perk.tone]} importantForAccessibility="no" />
                    <Text style={{ color: C.text1, fontSize: 12, fontFamily: 'DMSans_700Bold' }}>{perk.text}</Text>
                  </View>
                ))}
              </View>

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
                  borderRadius: 16,
                  elevation: 4,
                  flexDirection: 'row',
                  gap: 10,
                  justifyContent: 'center',
                  marginTop: compact ? 22 : 28,
                  minHeight: 56,
                  opacity: opening ? 0.8 : 1,
                  paddingHorizontal: 20,
                  paddingVertical: 14,
                  shadowColor: BMC_YELLOW,
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.35,
                  shadowRadius: 14,
                }}
              >
                {opening
                  ? <ActivityIndicator color={BMC_INK} />
                  : <Ionicons name="cafe" size={22} color={BMC_INK} />}
                <Text style={{ color: BMC_INK, fontSize: 17, fontFamily: 'DMSans_800ExtraBold', letterSpacing: -0.2 }}>
                  {opening ? 'Opening…' : 'Buy Me a Coffee'}
                </Text>
              </TouchableOpacity>

              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 10 }}>
                <Ionicons name="open-outline" size={13} color={C.text3} importantForAccessibility="no" />
                <Text style={{ color: C.text3, fontSize: 12, fontFamily: 'DMSans_600SemiBold' }}>
                  Opens buymeacoffee.com in your browser
                </Text>
              </View>

              {/* ── Notes ── */}
              <View style={{ alignItems: 'flex-start', backgroundColor: C.cardInner, borderColor: C.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, marginTop: 20, padding: 14 }}>
                <Ionicons name="heart-outline" size={16} color={HEART} style={{ marginTop: 1 }} importantForAccessibility="no" />
                <Text style={{ color: C.text2, flex: 1, fontSize: 13, fontFamily: 'DMSans_600SemiBold', lineHeight: 19 }}>
                  {SUPPORT_NOTE}
                </Text>
              </View>

              <Text style={{ color: C.text3, fontSize: 12, fontFamily: 'DMSans_400Regular', lineHeight: 18, marginTop: 14, textAlign: 'center' }}>
                Checkout is hosted securely by Buy Me a Coffee. Thunder Wallet never sees your payment details and shares no wallet data.
              </Text>
              <Text
                selectable
                accessibilityLabel={`Support page address: ${DONATION_DISPLAY_URL}`}
                style={{ color: C.text2, fontSize: 12, fontFamily: 'DMSans_700Bold', marginTop: 6, textAlign: 'center' }}
              >
                {DONATION_DISPLAY_URL}
              </Text>

              <TouchableOpacity
                onPress={handleClose}
                activeOpacity={0.65}
                accessibilityRole="button"
                accessibilityLabel="Maybe later"
                accessibilityHint="Returns to Settings"
                style={{ alignItems: 'center', marginTop: 10, paddingVertical: 12 }}
              >
                <Text style={{ color: C.text3, fontSize: 14, fontFamily: 'DMSans_600SemiBold' }}>Maybe later</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
