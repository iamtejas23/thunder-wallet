// Help for installing a new APK by hand. GitHub edition only: just UpdateModal.js uses it.
import { Alert, Linking } from 'react-native';

export const UPDATE_INSTALL_STEPS = [
  'Save the backup file to Google Drive, Downloads, or email.',
  'Download the new APK from GitHub.',
  'If install fails: uninstall the OLD app only after your backup is saved.',
  'Install the new APK, then Settings → Restore from backup.',
].join('\n');

export function confirmRiskyUpdateWithoutBackup(onConfirm) {
  Alert.alert(
    'Update without backup?',
    'If you uninstall the old app, ALL transactions, bills, and budgets are permanently deleted. Card numbers must be re-entered manually.\n\nOnly continue if you already saved a backup file.',
    [
      { text: 'Back up first', style: 'cancel' },
      { text: 'I already have a backup', style: 'destructive', onPress: onConfirm },
    ],
  );
}

export function showUpdateInstallGuide(downloadUrl) {
  Alert.alert(
    'How to install safely',
    UPDATE_INSTALL_STEPS,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Open download',
        onPress: () => { if (downloadUrl) Linking.openURL(downloadUrl); },
      },
    ],
  );
}
