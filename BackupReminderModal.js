import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from './ThemeContext';
import MeshBackground from './MeshBackground';
import { T } from './Typography';
import { HIT, S } from './Tokens';
import { Button, Sheet } from './Sheet';
import {
  createBackupAndShare,
  dismissBackupReminderForToday,
  formatLastBackupLabel,
  getLastBackupAt,
} from './BackupService';

export default function BackupReminderModal({ visible, onDismiss }) {
  const { C } = useTheme();
  const [busy, setBusy] = useState(false);
  const [lastLabel, setLastLabel] = useState('');

  useEffect(() => {
    if (!visible) return;
    getLastBackupAt().then((ts) => setLastLabel(formatLastBackupLabel(ts)));
  }, [visible]);

  const close = async (dismissForDay = false) => {
    if (dismissForDay) await dismissBackupReminderForToday();
    onDismiss();
  };

  const handleBackup = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBusy(true);
    try {
      await createBackupAndShare();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await close(true);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => close(true)}
      title="Back up your wallet"
      background={<MeshBackground blobs="cards" isDark={C.isDark} />}
    >
      <Text style={[T.body, { color: C.text2 }]}>
        Your data is stored only on this phone. Save a backup file so an update or reinstall never wipes your entries.
      </Text>
      {!!lastLabel && (
        <Text style={[T.caption, { color: C.text2, marginTop: S.sm }]}>{lastLabel}</Text>
      )}

      <Button
        label={busy ? 'Creating backup' : 'Save a backup'}
        icon="arrow-up-circle-outline"
        loading={busy}
        onPress={handleBackup}
        style={{ marginTop: S.xl }}
      />
      <TouchableOpacity
        onPress={() => close(true)}
        accessibilityRole="button"
        activeOpacity={0.6}
        style={{ alignItems: 'center', justifyContent: 'center', marginTop: S.xs, minHeight: HIT }}
      >
        <Text style={[T.bodyStrong, { color: C.text2 }]}>Remind me tomorrow</Text>
      </TouchableOpacity>
    </Sheet>
  );
}
