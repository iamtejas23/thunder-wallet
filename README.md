# Thunder Wallet

![Thunder Wallet: free, offline-first expense tracker for Android](docs/assets/img/og-image.png)

**Thunder Wallet is a free, offline-first personal finance and expense tracking app for Android.** Track income and expenses, manage budgets and recurring bills, explore spending analytics, export reports, and store card details in an on-device secure vault. No account, no cloud sync and no ads.

[![Latest release](https://img.shields.io/github/v/release/iamtejas23/thunder-wallet?color=F5A623&label=latest)](https://github.com/iamtejas23/thunder-wallet/releases/latest)
[![Android 10+](https://img.shields.io/badge/Android-10%2B-34D399)](https://thunder.cloudgrains.com/download/)

**Website:** [thunder.cloudgrains.com](https://thunder.cloudgrains.com/) · **Download:** [latest APK](https://github.com/iamtejas23/thunder-wallet/releases/latest) · **Install guide:** [thunder.cloudgrains.com/download](https://thunder.cloudgrains.com/download/) · **Privacy:** [what is stored and where](https://thunder.cloudgrains.com/privacy/)

> Thunder Wallet is a budgeting app. It is **not** a cryptocurrency or Lightning wallet, and it does not connect to banks or move money.

---

## Download and install

| Platform | Status |
|---|---|
| Android 10 or later | Available as an APK from [GitHub Releases](https://github.com/iamtejas23/thunder-wallet/releases/latest) |
| Google Play | Not listed |
| iOS | Not available |

1. On your phone, download `thunder-wallet-vX.Y.Z.apk` from the [latest release](https://github.com/iamtejas23/thunder-wallet/releases/latest).
2. Open the file and allow your browser or file manager to install unknown apps when Android asks.
3. Tap **Install**. Play Protect may ask you to confirm, because the app is not from Google Play.
4. To update from **v3.1.1 or later**, install the new APK **over** the existing app. Do not uninstall: uninstalling deletes all local data.

The [download page](https://thunder.cloudgrains.com/download/) lists the SHA-256 checksum and signing certificate for the current release.

> **Upgrading from v3.1.0 or earlier?** Those versions were signed with different certificates, so the current APK cannot be installed over them ("App not installed"). Uninstalling **permanently deletes all app data**, so in this order:
> 1. In the old version, use **Settings → Backup Data** and save the file outside the app.
> 2. Check that the backup file exists and is not empty.
> 3. Record your card details separately. Cards and the PIN are **not** included in backups.
> 4. Only then uninstall, install the new APK and use **Settings → Restore Data**.
>
> v3.1.1, v3.1.2 and v3.1.3 share the current release certificate, so updates from v3.1.1 onwards install in place.

---

## Features (v3.1.3)

**Tracking**
- Income and expense transactions with categories, notes, dates and optional daily, weekly or monthly repeats
- Search, income/expense filters, and date-range and amount-range filters
- Hide balance toggle; seven display currencies (GBP, EUR, CHF, USD, CAD, AUD, INR). There is no currency conversion

**Budgets and goals**
- Monthly budget, per-category budgets and a daily spending limit
- Savings goals with progress tracking and an in-app celebration screen when a goal is reached, plus a savings tracker

**Bills**
- Recurring bills repeating every 1, 2, 3, 6 or 12 months, or every N days
- Upcoming / Due soon / Overdue / Paid status; tapping **Pay** records the expense automatically
- Local reminders the day before and on the due date

**Analytics**
- This month's summary, money flow, category breakdown, comparison with last month
- Calendar spending heatmap, weekday spending, smart insights and a 0–100 financial health score
- What-if simulator for category spending

**Import and export**
- CSV import (Date + Amount, or Debit/Credit columns; common bank headings recognised; duplicate detection)
- CSV export and PDF reports
- Local JSON backup and restore, with a weekly backup reminder. Backups are unencrypted and never include cards or the PIN

**Security and privacy**
- Card numbers and CVVs in `expo-secure-store` (encrypted with an Android Keystore key; hardware backing depends on the device), revealed only after biometric or device-credential authentication; copied numbers cleared from the clipboard after 30 seconds
- Optional 4-digit PIN with biometric unlock, persistent increasing lockouts after repeated wrong PINs, and re-locking after 30 seconds in the background
- Screenshots and screen recording blocked app-wide
- Android Auto Backup disabled; no account, no analytics SDK, no ads
- The only network request is a GitHub Releases version check, at most every six hours, and it sends no wallet data

No app can guarantee absolute security. Rooted or compromised devices weaken any app's protection.

**Not included:** bank connections or sync, currency conversion, cloud backup or sync, iOS, Google Play distribution.

---

## Website

The marketing site in [`docs/`](docs/) is served by GitHub Pages at <https://thunder.cloudgrains.com/>. Pages are generated from [`scripts/website/pages/`](scripts/website/pages/):

```bash
python3 scripts/website/build_site.py      # regenerate docs/*.html and sitemap.xml
python3 scripts/website/validate_site.py   # SEO: titles, descriptions, headings, links, canonicals, sitemap, robots
npm test                                   # includes calculator unit tests
```

The **Website SEO** workflow (`.github/workflows/website-seo.yml`) runs both scripts on every pull request and push to `master` that touches the site, and fails if `docs/` is out of date or a check fails. New public pages go in `REQUIRED_PATHS` in `validate_site.py`.

When a new version is released, update `RELEASE` in `scripts/website/build_site.py` (version, date, APK URL, SHA-256, size), then rebuild. Marketing copy and launch drafts are in [`marketing/`](marketing/).

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native 0.86 + Expo SDK 57 |
| Navigation | React Navigation (Bottom Tabs) |
| Storage | AsyncStorage + expo-secure-store (Android Keystore) |
| Notifications | expo-notifications (scheduled local notifications) |
| Biometrics | expo-local-authentication |
| Graphics | react-native-svg (mesh backgrounds, splash) |
| Build | GitHub Actions → signed APK on GitHub Releases |

---

## Getting Started (Local Dev)

```bash
git clone https://github.com/iamtejas23/thunder-wallet.git
cd thunder-wallet
npm install
npx expo start --clear
```

> **Note:** Use a Node version supported by Expo SDK 57 (the project is tested with Node 20).

**Run on Android emulator:**
```bash
# Terminal 1 — start emulator
emulator -avd <YourAVD> -gpu swiftshader_indirect -no-snapshot-load

# Terminal 2 — start app (press 'a' once Metro is ready)
npx expo start --clear
```

---

## Building a Release APK

One command bumps every version field, commits, tags, and pushes — CI builds the APK and publishes it to GitHub Releases:

```bash
npm run release              # patch: 1.0.71 → 1.0.72
npm run release -- minor     # 1.0.71 → 1.1.0
npm run release -- major     # 1.0.71 → 2.0.0
npm run release -- 1.2.0     # explicit version
```

This updates `app.json`, `package.json`, `package-lock.json`, and `android/app/build.gradle` (`version` + `versionCode`), then creates tag `vX.Y.Z` and pushes. Settings and the APK always show the same version.

Preview without writing:
```bash
npm run release:dry
# or
npm run release -- patch --dry-run
```

The workflow (`.github/workflows/android-release.yml`) builds a lightweight `arm64-v8a` APK, verifies the tag matches the app version, signs with your **release keystore** (not debug), and attaches it to the GitHub Release.

### Release signing (required for CI)

1. Generate a release keystore (SHA-256 signature — do **not** use the debug keystore):

```bash
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore thunder-wallet-release.keystore \
  -alias thunder-wallet \
  -keyalg RSA -keysize 2048 \
  -sigalg SHA256withRSA \
  -validity 10000
```

2. Copy `android/keystore.properties.example` → `android/keystore.properties` for local builds (never commit).

3. Add these GitHub Actions **repository secrets**:
   - `RELEASE_KEYSTORE_BASE64` — `base64 -w0 thunder-wallet-release.keystore`
   - `RELEASE_KEYSTORE_PASSWORD`
   - `RELEASE_KEY_ALIAS`
   - `RELEASE_KEY_PASSWORD`

CI fails the build if release signing is not configured (prevents debug-signed production APKs).

**Manual local build:**
```bash
cd android && ./gradlew assembleRelease \
  -PreactNativeArchitectures=arm64-v8a \
  -Pexpo.useLegacyPackaging=true \
  --no-daemon
# Output: android/app/build/outputs/apk/release/app-release.apk
```

---

## iOS Build (EAS, experimental)

There is no supported or distributed iOS version. These commands are for local experiments only.

```bash
# Simulator build — no Apple Developer account needed
npx eas-cli build --platform ios --profile simulator

# Real device / TestFlight — requires Apple Developer account ($99/yr)
npx eas-cli build --platform ios --profile preview
```

---

## Project Structure

```
thunder-wallet/
├── App.js                  # Splash screen + app entry
├── MainApp.js              # Tab navigator + all screens + business logic
├── MeshBackground.js       # SVG mesh grid + color blobs (shared background)
├── UpdateChecker.js        # GitHub Releases version check hook
├── UpdateModal.js          # Update flow with mandatory backup gate
├── BackupService.js        # Backup create/restore + reminder helpers
├── BackupReminderModal.js  # Weekly backup nudge on app open
├── NotificationService.js  # Daily review + bill reminder scheduling
├── ThemeContext.js         # Dark / light theme provider
├── CardScreen.js           # Secure card vault
├── BillsScreen.js          # Bills tracker
├── SettingsScreen.js       # Settings + update checker
├── PinScreen.js            # PIN setup + verification
├── OnboardingScreen.js     # First-launch onboarding
├── docs/                   # GitHub Pages website (generated, see scripts/website)
├── scripts/website/        # Website builder, page sources and validator
├── marketing/              # Launch copy, captions and social images (not published)
└── .github/workflows/      # CI: Android APK build + release
```

---

## Contributing

Issues and pull requests are welcome. Please [open an issue](https://github.com/iamtejas23/thunder-wallet/issues) to report a bug or suggest a feature, and avoid posting personal financial data or card details in issues. The codebase is plain React Native with no unusual abstractions. Run `npm test` before opening a pull request.

## License

- **Source code:** MIT License, Copyright (c) 2024–2026 Tejas Mane. See [LICENSE](LICENSE).
- **Brand assets are excluded.** The MIT License does not give permission to reuse the Thunder Wallet name, logos, app and launcher icons, favicons, splash screens or promotional artwork. They are not covered by the MIT grant, and all rights are reserved. [TRADEMARKS.md](TRADEMARKS.md) sets out the full scope and lists the asset paths. If you publish a fork or modified build, replace these assets with your own.
- **Third-party components** (npm packages, Android libraries, fonts and icons) keep their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The Android app also includes some proprietary Google Play services libraries, which are listed there.

Built by [@iamtejas23](https://github.com/iamtejas23)
