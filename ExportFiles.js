// The app's own copies of files it made for sharing (CSV, PDF, JSON backup) and
// of files picked for import. They sit in private app storage, so the user cannot
// see or delete them; the app has to clean up after itself.
import * as FileSystem from 'expo-file-system/legacy';

const EXPORT_RE = /^thunder-wallet-.+\.(?:json|csv|pdf)$/i;
// The app that receives a shared file may still be reading it, so keep recent ones.
export const KEEP_EXPORTS_MS = 24 * 60 * 60 * 1000;

async function exportFiles() {
  const dirs = [...new Set([FileSystem.documentDirectory, FileSystem.cacheDirectory].filter(Boolean))];
  const lists = await Promise.all(dirs.map(async (dir) => (
    (await FileSystem.readDirectoryAsync(dir)).filter((name) => EXPORT_RE.test(name)).map((name) => `${dir}${name}`)
  )));
  return lists.flat();
}

/** Called before each new export. Never throws: a failed clean-up must not stop an export. */
export async function deleteOldExports(now = Date.now()) {
  try {
    await Promise.all((await exportFiles()).map(async (uri) => {
      const info = await FileSystem.getInfoAsync(uri);
      const modified = info.modificationTime * 1000; // seconds; missing gives NaN, which keeps the file
      if (info.exists && now - modified > KEEP_EXPORTS_MS) await FileSystem.deleteAsync(uri, { idempotent: true });
    }));
  } catch {}
}

/** Used by "Reset all data". Throws if anything could not be deleted. */
export async function deleteAllExports() {
  const picked = FileSystem.cacheDirectory
    ? ['DocumentPicker', 'Print'].map((name) => `${FileSystem.cacheDirectory}${name}`)
    : [];
  await Promise.all([...await exportFiles(), ...picked].map((uri) => FileSystem.deleteAsync(uri, { idempotent: true })));
}
