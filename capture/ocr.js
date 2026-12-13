// Smart Expense Capture: device side of screenshot reading.
//
// • The screenshot is chosen in the system picker (no storage/media permission).
// • The picker's private cache copy is deleted as soon as it has been read.
// • Text recognition runs on the device (ThunderOcr → ML Kit bundled model).

import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import ThunderOcr from '../modules/thunder-ocr';
import { CAPTURE_ERROR } from './pipeline';

export const isOcrAvailable = () => !!ThunderOcr && typeof ThunderOcr.recognizeTextAsync === 'function';

/** @returns {Promise<string|null>} a file:// URI in the app cache, or null if cancelled */
export async function pickScreenshot() {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/*'], copyToCacheDirectory: true, multiple: false });
  if (result.canceled) return null;
  return result.assets?.[0]?.uri ?? null;
}

export async function recognizeText(uri) {
  if (!isOcrAvailable()) {
    const error = new Error('Text recognition is not available on this device.');
    error.code = CAPTURE_ERROR.OCR_UNAVAILABLE;
    throw error;
  }
  return ThunderOcr.recognizeTextAsync(uri);
}

/** Delete our own cache copy. Files that belong to other apps are never touched. */
export async function deleteCachedCopy(uri) {
  const cache = FileSystem.cacheDirectory;
  if (!uri || !cache || !uri.startsWith(cache)) return;
  await FileSystem.deleteAsync(uri, { idempotent: true });
}
