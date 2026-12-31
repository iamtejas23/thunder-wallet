import React, { useEffect, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { useTheme } from './ThemeContext';
import MeshBackground from './MeshBackground';
import { T } from './Typography';
import { HIT, S } from './Tokens';
import { Button, Sheet } from './Sheet';
import { createBackupAndShare } from './BackupService';
import { confirmRiskyUpdateWithoutBackup, showUpdateInstallGuide } from './UpdateGuide';

export default function UpdateModal({ visible, latestVersion, downloadUrl, onDismiss }) {
  const { C } = useTheme();
  const [backupReady, setBackupReady] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    if (visible) {
      setBackupReady(false);
      setBackingUp(false);
    }
  }, [visible]);

  const handleBackupFirst = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBackingUp(true);
    try {
      await createBackupAndShare();
      setBackupReady(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        'Backup created',
        'Save the file to Google Drive or Downloads before continuing. You will need it if the update asks you to uninstall the old app.',
      );
    } catch (e) {
      Alert.alert('Backup failed', e?.message ?? 'Could not create backup file.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleUpdate = () => {
    if (!backupReady) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    showUpdateInstallGuide(downloadUrl);
    onDismiss();
  };

  const handleLater = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onDismiss();
  };

  const currentVersion = Constants.expoConfig?.version ?? '';
  const remoteClean = (latestVersion ?? '').replace(/^v/, '');

  return (
    <Sheet
      visible={visible}
      onClose={handleLater}
      title="Update available"
      background={<MeshBackground blobs="cards" isDark={C.isDark} />}
    >
      <Text
        style={[T.body, { color: C.text2, fontVariant: ['tabular-nums'] }]}
        accessibilityLabel={`Version ${remoteClean} is available.${currentVersion ? ` You have ${currentVersion}.` : ''}`}
      >
        {currentVersion ? `${currentVersion} → ` : 'Version '}
        <Text style={{ color: C.text1 }}>{remoteClean}</Text>
      </Text>

      <View style={{ flexDirection: 'row', gap: S.sm, marginTop: S.lg }}>
        <Ionicons name="warning-outline" size={20} color={C.expense} style={{ marginTop: 1 }} />
        <Text style={[T.body, { color: C.text1, flex: 1 }]}>
          Save a backup before updating. Uninstalling the old app deletes all data on this phone, and it can't be recovered.
        </Text>
      </View>

      {backupReady && (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: S.xs, marginTop: S.md }}>
          <Ionicons name="checkmark-circle" size={18} color={C.income} />
          <Text style={[T.bodyStrong, { color: C.income, flex: 1 }]}>Backup done. You can download the update.</Text>
        </View>
      )}

      <Button
        label={backingUp ? 'Creating backup' : '1. Save a backup'}
        icon={backupReady ? 'checkmark' : 'arrow-up-circle-outline'}
        variant={backupReady ? 'secondary' : 'primary'}
        loading={backingUp}
        onPress={handleBackupFirst}
        style={{ marginTop: S.xl }}
      />
      <Button
        label="2. Download the update"
        icon="download-outline"
        disabled={!backupReady}
        onPress={handleUpdate}
        style={{ marginTop: S.sm }}
      />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: S.xs }}>
        <TouchableOpacity
          onPress={() => confirmRiskyUpdateWithoutBackup(() => setBackupReady(true))}
          accessibilityRole="button"
          activeOpacity={0.6}
          style={{ justifyContent: 'center', minHeight: HIT }}
        >
          <Text style={[T.bodyStrong, { color: C.text2 }]}>I already have a backup</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleLater}
          accessibilityRole="button"
          activeOpacity={0.6}
          style={{ justifyContent: 'center', minHeight: HIT }}
        >
          <Text style={[T.bodyStrong, { color: C.text2 }]}>Not now</Text>
        </TouchableOpacity>
      </View>
    </Sheet>
  );
}
