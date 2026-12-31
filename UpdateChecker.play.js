// Google Play edition: Play delivers updates, so the app never looks for them itself.
export async function fetchLatestRelease() {
  return null;
}

export function useUpdateChecker() {
  return { hasUpdate: false, latestVersion: undefined, downloadUrl: undefined, dismiss: () => {} };
}
