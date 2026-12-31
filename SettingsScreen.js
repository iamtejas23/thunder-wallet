import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import Constants from 'expo-constants';
import { alpha, useTheme } from './ThemeContext';
import MeshBackground from './MeshBackground';
import { SELF_UPDATE, SUPPORT_SUBLABEL } from './Distribution';
import { fetchLatestRelease } from './UpdateChecker';
import UpdateModal from './UpdateModal';
import SupportModal from './SupportScreen';
import PinScreen, { PIN_ENABLED_KEY, clearStoredPin } from './PinScreen';
import { isNotificationsEnabled, setNotificationsEnabled, requestNotificationPermission } from './NotificationService';
import { CURRENCIES, formatMoney, parseAmount, useCurrency } from './CurrencyContext';
import {
  createBackupAndShare,
  formatLastBackupLabel,
  getLastBackupAt,
  markBackupCompleted,
  parseRestorePayload,
  BACKUP_KEYS,
} from './BackupService';
import { T } from './Typography';
import { R, S, elevation } from './Tokens';
import { Button, Input, Segmented, Sheet } from './Sheet';

const PRIVACY_POLICY_URL = 'https://thunder.cloudgrains.com/privacy/';

async function openPrivacyPolicy() {
  try {
    await Linking.openURL(PRIVACY_POLICY_URL);
  } catch {
    Alert.alert("Couldn't open your browser", `You can read the privacy policy at ${PRIVACY_POLICY_URL}`);
  }
}

// ── Primitives ─────────────────────────────────────────────────────────────────

const THEME_OPTIONS = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

// A titled group of rows. The title is a plain sentence-case label, and an
// optional footnote sits under the group.
function Section({ title, footnote, children }) {
  const { C } = useTheme();
  return (
    <View style={{ marginTop: S.xl }}>
      {!!title && (
        <Text accessibilityRole="header" style={[T.label, { color: C.text2, marginBottom: S.xs, marginLeft: S.xxs }]}>{title}</Text>
      )}
      <View style={[{ backgroundColor: C.card, borderColor: C.border, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' }, elevation(C)]}>
        {children}
      </View>
      {!!footnote && (
        <Text style={[T.caption, { color: C.text2, marginLeft: S.xxs, marginTop: S.xs }]}>{footnote}</Text>
      )}
    </View>
  );
}

// One settings row: neutral leading icon, label, optional sublabel, and a
// trailing value, switch or chevron.
function Row({ icon, label, sublabel, value, right, onPress, showSep = true, destructive = false, busy = false, chevron, accessibilityLabel, accessibilityHint }) {
  const { C } = useTheme();
  const labelColor = destructive ? C.expense : C.text1;
  const showChevron = chevron ?? (!!onPress && !destructive);
  const content = (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: sublabel ? 64 : 52, paddingHorizontal: S.md, paddingVertical: S.xs }}>
      {!!icon && <Ionicons name={icon} size={20} color={destructive ? C.expense : C.text2} />}
      <View style={{ flex: 1 }}>
        <Text style={[T.body, { color: labelColor }]}>{label}</Text>
        {!!sublabel && <Text style={[T.caption, { color: C.text2, marginTop: 1 }]}>{sublabel}</Text>}
      </View>
      {!!value && <Text style={[T.body, { color: C.text2 }]} numberOfLines={1}>{value}</Text>}
      {busy ? <ActivityIndicator size="small" color={C.text2} /> : right}
      {!busy && showChevron && <Ionicons name="chevron-forward" size={16} color={C.text3} />}
    </View>
  );

  return (
    <View>
      {onPress ? (
        <TouchableOpacity
          onPress={onPress}
          disabled={busy}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel || (sublabel ? `${label}, ${sublabel}` : label)}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ busy, disabled: busy }}
        >
          {content}
        </TouchableOpacity>
      ) : (
        // Static rows read as one item; rows holding a control stay unfocused so the control is reachable.
        <View accessible={!right} accessibilityLabel={right ? undefined : accessibilityLabel || [label, sublabel, value].filter(Boolean).join(', ')}>
          {content}
        </View>
      )}
      {showSep && (
        <View style={{ backgroundColor: C.divider, height: StyleSheet.hairlineWidth, marginLeft: icon ? S.md + 20 + S.sm : S.md }} />
      )}
    </View>
  );
}

// Row with a switch on the right.
function SwitchRow({ icon, label, sublabel, value, onValueChange, showSep }) {
  const { C } = useTheme();
  return (
    <Row
      icon={icon}
      label={label}
      sublabel={sublabel}
      showSep={showSep}
      chevron={false}
      right={
        <Switch
          value={value}
          onValueChange={onValueChange}
          accessibilityLabel={label}
          trackColor={{ false: alpha(C.text3, 0.45), true: C.accentFill }}
          thumbColor={C.onColor}
          ios_backgroundColor={alpha(C.text3, 0.45)}
        />
      }
    />
  );
}

// ── Currency picker ────────────────────────────────────────────────────────────

const CURRENCY_PREVIEW_AMOUNT = 1234.5;

function CurrencyPickerModal({ visible, onClose, selected, onSelect }) {
  const { C } = useTheme();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Currency"
      subtitle="Only the symbol and number format change. Amounts are not converted, so 500 stays 500."
      maxHeight="88%"
    >
      <ScrollView showsVerticalScrollIndicator={false}>
        <View accessibilityRole="radiogroup" style={{ backgroundColor: C.cardInner, borderRadius: R.md, overflow: 'hidden' }}>
          {CURRENCIES.map((cur, i) => {
            const active = cur.code === selected;
            return (
              <View key={cur.code}>
                {i > 0 && <View style={{ backgroundColor: C.divider, height: StyleSheet.hairlineWidth, marginLeft: S.md + 40 + S.sm }} />}
                <TouchableOpacity
                  onPress={() => onSelect(cur.code)}
                  activeOpacity={0.6}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  accessibilityLabel={`${cur.name}, ${cur.code}`}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: S.sm, minHeight: 60, paddingHorizontal: S.md }}
                >
                  <Text
                    style={[T.headline, { color: C.text1, textAlign: 'center', width: 40 }, cur.symbol.length > 2 && { fontSize: 13 }]}
                    numberOfLines={1}
                  >
                    {cur.symbol}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[T.bodyStrong, { color: C.text1 }]}>{cur.name}</Text>
                    <Text style={[T.caption, { color: C.text2 }]}>{cur.code}, {cur.region}</Text>
                  </View>
                  <Text style={[T.caption, { color: C.text2, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                    {formatMoney(CURRENCY_PREVIEW_AMOUNT, { code: cur.code })}
                  </Text>
                  <View style={{ alignItems: 'center', width: 20 }}>
                    {active && <Ionicons name="checkmark" size={20} color={C.accent} />}
                  </View>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </Sheet>
  );
}

// ── Main Screen ────────────────────────────────────────────────────────────────

const SettingsScreen = ({ resetAllData, hideBalanceFeature, onHideBalanceChange, dailySpendLimit, onDailyLimitChange, onRestoreData }) => {
  const { C, isDark, preference, setPreference } = useTheme();
  const { code: currencyCode, info: currencyInfo, symbol: currencySymbol, setCurrency } = useCurrency();
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [hideBalanceEnabled, setHideBalanceEnabled] = useState(hideBalanceFeature ?? false);
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [showChangePin, setShowChangePin] = useState(false);
  const [checking, setChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState(null);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [showDailyLimitModal, setShowDailyLimitModal] = useState(false);
  const [dailyLimitInput, setDailyLimitInput] = useState('');
  const [lastBackupLabel, setLastBackupLabel] = useState('');
  const [showSupport, setShowSupport] = useState(false);

  const refreshBackupLabel = useCallback(async () => {
    const ts = await getLastBackupAt();
    setLastBackupLabel(formatLastBackupLabel(ts));
  }, []);

  const handleCheckUpdate = useCallback(async () => {
    setChecking(true);
    try {
      const current = Constants.expoConfig?.version ?? '0.0.0';
      const release = await fetchLatestRelease();
      if (release?.isNewer) {
        setUpdateResult({ latestVersion: release.latestVersion, downloadUrl: release.downloadUrl });
      } else {
        Alert.alert('You\'re up to date', `Thunder Wallet v${current} is the latest version.`);
      }
    } catch {
      Alert.alert('Check failed', 'Could not reach GitHub. Try again later.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const [notif, pin, hideBalance] = await Promise.all([
        isNotificationsEnabled(),
        AsyncStorage.getItem(PIN_ENABLED_KEY),
        AsyncStorage.getItem('hideBalanceFeature'),
      ]);
      setNotifEnabled(notif);
      setPinEnabled(pin === 'true');
      setHideBalanceEnabled(hideBalance === 'true');
      await refreshBackupLabel();
    })();
  }, [refreshBackupLabel]);

  const handleNotifToggle = async (val) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (val) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert('Permission needed', 'Enable notifications in your device Settings to receive daily reminders.');
        return;
      }
    }
    await setNotificationsEnabled(val);
    setNotifEnabled(val);
  };

  const handlePinToggle = async (val) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (val) {
      setShowPinSetup(true);
    } else {
      Alert.alert('Remove PIN?', 'Your app will no longer require a PIN to open.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove PIN', style: 'destructive', onPress: async () => {
            await clearStoredPin();
            setPinEnabled(false);
          },
        },
      ]);
    }
  };

  const handleHideBalanceToggle = async (val) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setHideBalanceEnabled(val);
    onHideBalanceChange?.(val);
    await AsyncStorage.setItem('hideBalanceFeature', val ? 'true' : 'false');
  };

  const handleBackup = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsBackingUp(true);
    try {
      await createBackupAndShare();
      Alert.alert(
        'Did you save the backup?',
        'The share sheet has closed. Your backup is safe only if you chose a place such as Files, Downloads, or Drive and completed the save.',
        [
          { text: 'Not yet', style: 'cancel' },
          { text: 'I saved it', onPress: async () => {
            try {
              await markBackupCompleted();
              await refreshBackupLabel();
              Alert.alert('Backup saved', 'Keep the file somewhere you can access after reinstalling. Card details and your PIN are not included.');
            } catch {
              Alert.alert('Could not update backup status', 'Your file may still be saved. Keep it somewhere safe.');
            }
          } },
        ],
      );
    } catch (e) {
      Alert.alert('Backup failed', e?.message ?? 'Could not create backup file.');
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleRestore = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsRestoring(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.uri) throw new Error('Could not read the selected file.');
      let preview;
      let parsedBackup;
      try {
        const content = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
        parsedBackup = JSON.parse(content);
        preview = parseRestorePayload(parsedBackup);
      } catch {
        throw new Error('This file is not a valid Thunder Wallet backup. Your current data has not been changed.');
      }
      const { pairs, restore } = preview;
      const exportedAt = new Date(parsedBackup.exportedAt);
      const dateLabel = Number.isNaN(exportedAt.getTime()) ? 'Date unavailable' : exportedAt.toLocaleString();
      const summary = [
        `${restore.transactions.length} transactions`,
        `${restore.bills.length} bills`,
        `${restore.goals.length} savings goals`,
        `${restore.savings.length} savings entries`,
      ].join(' · ');
      const currencyLine = restore.currency && restore.currency !== currencyCode
        ? `\nCurrency: ${restore.currency} (display only — amounts are not converted)`
        : '';
      Alert.alert(
        'Review backup',
        `Backup date: ${dateLabel}\nContains: ${summary}${currencyLine}\n\nContinuing replaces your current transactions, budgets, bills, goals, and savings. This cannot be undone. Card details and your PIN are not included and will remain unchanged.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace my data', style: 'destructive', onPress: async () => {
            try {
              const previous = await AsyncStorage.multiGet(BACKUP_KEYS);
              try {
                await AsyncStorage.multiSet(pairs);
              } catch (writeError) {
                await AsyncStorage.multiRemove(previous.filter(([, value]) => value == null).map(([key]) => key));
                await AsyncStorage.multiSet(previous.filter(([, value]) => value != null).map(([key, value]) => [key, value]));
                throw writeError;
              }
              onRestoreData?.(restore);
              if (restore.currency) {
                try { await setCurrency(restore.currency); } catch {}
              }
              await refreshBackupLabel();
              Alert.alert('Restore complete', 'Your wallet data has been restored.');
            } catch {
              Alert.alert('Restore failed', 'Your data could not be restored. Please try again.');
            }
          } },
        ],
      );
    } catch (error) {
      if (error?.message) Alert.alert('Restore failed', error.message);
      else Alert.alert('Restore failed', 'Could not open the selected backup file.');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleSaveDailyLimit = () => {
    const val = parseAmount(dailyLimitInput);
    if (dailyLimitInput.trim() === '' || val === 0) {
      onDailyLimitChange?.(0);
    } else if (!Number.isFinite(val) || val <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid amount or leave blank to disable.');
      return;
    } else {
      onDailyLimitChange?.(val);
    }
    setShowDailyLimitModal(false);
  };

  const handleSelectCurrency = async (code) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowCurrencyPicker(false);
    if (code === currencyCode) return;
    try {
      await setCurrency(code);
    } catch {
      Alert.alert('Could not change currency', 'Please try again.');
    }
  };

  const handleReset = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Reset all data?',
      'This will permanently delete all transactions, goals, bills, savings and cards, and any export copies kept inside the app. Back up first if you want to keep a copy. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Everything', style: 'destructive',
          onPress: async () => {
            if (await resetAllData()) Alert.alert('Done', 'All data has been cleared.');
          },
        },
      ],
    );
  };

  if (showPinSetup) {
    return (
      <PinScreen
        mode="setup"
        onSuccess={() => { setPinEnabled(true); setShowPinSetup(false); }}
        onCancel={() => setShowPinSetup(false)}
      />
    );
  }

  if (showChangePin) {
    return (
      <PinScreen
        mode="change"
        onSuccess={() => {
          setShowChangePin(false);
          Alert.alert('PIN updated', 'Your PIN has been changed successfully.');
        }}
        onCancel={() => setShowChangePin(false)}
      />
    );
  }

  const version = Constants.expoConfig?.version ?? '?';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <MeshBackground blobs="analytics" isDark={C.isDark} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: S.gutter, paddingTop: S.xs, paddingBottom: 120 }}
      >
        <View style={{ justifyContent: 'center', minHeight: 56 }}>
          <Text accessibilityRole="header" style={[T.title, { color: C.text1 }]}>Settings</Text>
        </View>

        {/* Theme: System / Light / Dark. System follows the device setting. */}
        <Section
          title="Appearance"
          footnote={preference === 'system' ? `Matches your device. Currently ${isDark ? 'dark' : 'light'}.` : `Always ${preference}.`}
        >
          <View style={{ padding: S.xxs }}>
            <Segmented
              value={preference}
              onChange={(key) => { Haptics.selectionAsync(); setPreference(key); }}
              options={THEME_OPTIONS.map((opt) => ({ value: opt.key, label: opt.label }))}
            />
          </View>
        </Section>

        <Section title="General">
          <Row
            icon="cash-outline"
            label="Currency"
            sublabel={`${currencyInfo.name}, ${formatMoney(CURRENCY_PREVIEW_AMOUNT)}`}
            value={`${currencySymbol} ${currencyCode}`}
            onPress={() => { Haptics.selectionAsync(); setShowCurrencyPicker(true); }}
          />
          <SwitchRow
            icon="notifications-outline"
            label="Day in review"
            sublabel="A spending summary every day at 9 PM"
            value={notifEnabled}
            onValueChange={handleNotifToggle}
          />
          <Row
            icon="speedometer-outline"
            label="Daily spending limit"
            sublabel="Alerts you when a day's spending goes over it"
            value={dailySpendLimit > 0 ? formatMoney(dailySpendLimit, { maximumFractionDigits: 'auto' }) : 'Off'}
            showSep={false}
            onPress={() => { setDailyLimitInput(dailySpendLimit > 0 ? String(dailySpendLimit) : ''); setShowDailyLimitModal(true); }}
          />
        </Section>

        <Section title="Security">
          <SwitchRow
            icon="lock-closed-outline"
            label="App lock"
            sublabel="Ask for your PIN or fingerprint to open the app"
            value={pinEnabled}
            onValueChange={handlePinToggle}
          />
          {pinEnabled && (
            <Row
              icon="keypad-outline"
              label="Change PIN"
              onPress={() => { Haptics.selectionAsync(); setShowChangePin(true); }}
            />
          )}
          <SwitchRow
            icon="eye-off-outline"
            label="Hide balance"
            sublabel="Adds an eye button on Home to mask amounts"
            value={hideBalanceEnabled}
            onValueChange={handleHideBalanceToggle}
          />
          <Row
            icon="phone-portrait-outline"
            label="Screenshot protection"
            sublabel="Screenshots and screen recording are blocked"
            value="On"
            showSep={false}
          />
        </Section>

        <Section
          title="Your data"
          footnote="Everything is stored on this device and works offline. Nothing is shared or sent anywhere."
        >
          <Row
            icon="arrow-up-circle-outline"
            label="Back up"
            sublabel={isBackingUp ? 'Creating the backup file' : lastBackupLabel || 'Save a copy before you update the app'}
            busy={isBackingUp}
            onPress={handleBackup}
          />
          <Row
            icon="arrow-down-circle-outline"
            label="Restore from backup"
            sublabel="Replaces your data with a Thunder Wallet backup file"
            busy={isRestoring}
            showSep={false}
            onPress={handleRestore}
          />
        </Section>

        <Section>
          <Row
            icon="trash-outline"
            label="Reset all data"
            sublabel="Deletes every entry, bill, goal and saving"
            destructive
            showSep={false}
            onPress={handleReset}
          />
        </Section>

        <Section title="About">
          <Row
            icon="shield-checkmark-outline"
            label="Privacy policy"
            sublabel="What is stored, and where"
            accessibilityHint="Opens the privacy policy in your browser"
            chevron={false}
            right={<Ionicons name="open-outline" size={16} color={C.text3} />}
            onPress={openPrivacyPolicy}
          />
          {!!SUPPORT_SUBLABEL && (
            <Row
              icon="heart-outline"
              label="Support the project"
              sublabel={SUPPORT_SUBLABEL}
              accessibilityLabel="Support the project"
              accessibilityHint="Opens the support screen"
              onPress={() => { Haptics.selectionAsync(); setShowSupport(true); }}
            />
          )}
          {SELF_UPDATE && (
            <Row
              icon="refresh-outline"
              label="Check for updates"
              sublabel={checking ? 'Checking GitHub' : `Version ${version}`}
              busy={checking}
              onPress={handleCheckUpdate}
            />
          )}
          <Row
            icon="logo-github"
            label="Built by Tejas Mane"
            sublabel="Source code on GitHub"
            accessibilityHint="Opens GitHub in your browser"
            showSep={false}
            chevron={false}
            right={<Ionicons name="open-outline" size={16} color={C.text3} />}
            onPress={() => Linking.openURL('https://github.com/iamtejas23')}
          />
        </Section>

        <View style={{ alignItems: 'center', gap: S.xs, marginTop: S.xxl }}>
          <Image source={require('./assets/logo.png')} style={{ borderRadius: 8, height: 32, width: 32 }} resizeMode="cover" accessibilityIgnoresInvertColors />
          <Text style={[T.caption, { color: C.text2, textAlign: 'center' }]}>
            Thunder Wallet {version}{'\n'}Free, with no ads or tracking.
          </Text>
        </View>
      </ScrollView>

      <CurrencyPickerModal
        visible={showCurrencyPicker}
        onClose={() => setShowCurrencyPicker(false)}
        selected={currencyCode}
        onSelect={handleSelectCurrency}
      />

      <UpdateModal
        visible={!!updateResult}
        latestVersion={updateResult?.latestVersion}
        downloadUrl={updateResult?.downloadUrl}
        onDismiss={() => setUpdateResult(null)}
      />

      <SupportModal visible={showSupport} onClose={() => setShowSupport(false)} />

      <Sheet
        visible={showDailyLimitModal}
        onClose={() => setShowDailyLimitModal(false)}
        title="Daily spending limit"
        subtitle="You get an alert when a day's expenses go over this amount. Leave it blank to turn the limit off."
      >
        <Input
          large
          prefix={currencySymbol}
          value={dailyLimitInput}
          onChangeText={setDailyLimitInput}
          keyboardType="number-pad"
          placeholder="0"
          autoFocus
          accessibilityLabel="Daily spending limit"
        />
        <Button label="Save" onPress={handleSaveDailyLimit} style={{ marginTop: S.lg }} />
      </Sheet>
    </SafeAreaView>
  );
};

export default SettingsScreen;
