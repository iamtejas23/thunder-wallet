<h1 align="center"><img src=".github/readme/banner.png" alt="Thunder Wallet: track your money offline. No account, no cloud, no ads." width="100%"></h1>

<p align="center">
  <b>Thunder Wallet is a free, offline-first expense tracker for Android.</b><br>
  Your spending, budgets and bills stay on your phone.
</p>

<p align="center">
  <a href="https://github.com/iamtejas23/thunder-wallet/releases/latest"><img alt="Download the latest APK" src="https://img.shields.io/badge/Download_APK-0b6e66?style=for-the-badge&logo=android&logoColor=white"></a>
  <a href="https://thunder.cloudgrains.com/"><img alt="Visit the website" src="https://img.shields.io/badge/Website-1a1a1a?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="https://github.com/iamtejas23/thunder-wallet/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/iamtejas23/thunder-wallet?color=0b6e66&label=latest"></a>
  <a href="https://thunder.cloudgrains.com/download/"><img alt="Android 10 or later" src="https://img.shields.io/badge/Android-10%2B-0b6e66"></a>
  <a href="LICENSE"><img alt="Source code: MIT License" src="https://img.shields.io/badge/code-MIT-0b6e66"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#privacy-and-security">Privacy</a> ·
  <a href="#build-it-yourself">Build it</a> ·
  <a href="#contributing">Contribute</a>
</p>

## A bank message becomes an expense

<img src=".github/readme/demo.gif" alt="Animated illustration: a bank message about a 340 rupee payment is shared to Thunder Wallet, the amount, payee and date are read, and one tap adds the expense." width="100%">

Share the message, check what was read, tap **Add expense**. [Try the reader in your browser](https://thunder.cloudgrains.com/#capture): it runs the app's own code, and nothing you type is sent.

## Five screens

<img src=".github/readme/screens.png" alt="Illustrations of the Home, Activity, Analytics, Bills and Cards screens" width="100%">

<p align="center"><sub>Pictures on this page are illustrations with example data. The app blocks screenshots to protect your details.</sub></p>

## Features

<table>
<tr>
<td width="50%" valign="top"><img src=".github/readme/icons/capture.svg" width="44" height="44" alt=""><br><b>Smart Expense Capture</b><br>Scan a payment screenshot, paste a bank SMS, or share one in. The text is read on your phone, offline.</td>
<td width="50%" valign="top"><img src=".github/readme/icons/track.svg" width="44" height="44" alt=""><br><b>Income and expenses</b><br>Categories, notes, repeats, search, and filters by date or amount.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src=".github/readme/icons/budget.svg" width="44" height="44" alt=""><br><b>Budgets and goals</b><br>Monthly, category and daily limits, plus savings goals with progress.</td>
<td width="50%" valign="top"><img src=".github/readme/icons/bills.svg" width="44" height="44" alt=""><br><b>Recurring bills</b><br>Due dates, paid status, and reminders the day before and on the day.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src=".github/readme/icons/analytics.svg" width="44" height="44" alt=""><br><b>Spending analytics</b><br>Category breakdowns, a spending heatmap, a 0 to 100 health score and a what-if simulator.</td>
<td width="50%" valign="top"><img src=".github/readme/icons/vault.svg" width="44" height="44" alt=""><br><b>Card vault and PIN</b><br>Card numbers sit in Android secure storage, behind your fingerprint, face or device PIN.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src=".github/readme/icons/files.svg" width="44" height="44" alt=""><br><b>CSV and PDF</b><br>Import a bank statement, export your transactions, or print a report.</td>
<td width="50%" valign="top"><img src=".github/readme/icons/backup.svg" width="44" height="44" alt=""><br><b>Backup and restore</b><br>Save your data to a file you control and bring it back on a new phone.</td>
</tr>
</table>

[See every feature](https://thunder.cloudgrains.com/features/)

### Add payments without typing

<img src=".github/readme/capture.png" alt="Illustration: a pasted bank SMS with the amount, payee, date and category read from it, each marked Found, Check or Suggested" width="100%">

It reads amounts in ₹, $, €, £, C$, A$ and CHF, warns about payments you already recorded, and saves nothing until you confirm. Recognition can make mistakes, so every field is shown for you to check. [How it works](https://thunder.cloudgrains.com/features/smart-expense-capture/)

<table>
<tr>
<td width="50%" valign="top"><img src=".github/readme/bills.png" alt="Illustration of the Bills screen with paid and unpaid bills" width="100%"><br><b>Know what is due</b><br>Tap Pay and the bill is added to your expenses. Bills can repeat every 1, 2, 3, 6 or 12 months, or every set number of days.</td>
<td width="50%" valign="top"><img src=".github/readme/vault.png" alt="Illustration of the card vault with a masked example card" width="100%"><br><b>Keep cards locked</b><br>Numbers stay hidden until you verify. A copied number is cleared from the clipboard after 30 seconds.</td>
</tr>
</table>

### Bring in your bank statement

<img src=".github/readme/csv.png" alt="Illustration: a CSV bank statement on a laptop is imported on the phone, with one row flagged as a possible duplicate" width="100%">

Download a CSV from your bank and import it. Common column names are recognised, and possible duplicates are flagged before anything is added. [CSV guide](https://thunder.cloudgrains.com/guides/csv-expense-tracking/)

## Install

Thunder Wallet needs **Android 10 or later**. It is distributed here on GitHub, not on Google Play.

1. On your phone, download the APK from the [latest release](https://github.com/iamtejas23/thunder-wallet/releases/latest).
2. Open it, and allow your browser or file manager to install unknown apps when Android asks.
3. Tap **Install**. Play Protect may ask you to confirm.
4. Choose your currency and add your first expense.

**Updating from v3.1.1 or later?** Install the new APK over the existing app. Do not uninstall first, because that deletes all your data.

<details>
<summary><b>Updating from v3.1.0 or earlier? Read this first</b></summary>
<br>

Those versions were signed with different certificates, so the current APK cannot be installed over them ("App not installed"). Uninstalling **permanently deletes all app data**, so in this order:

1. In the old version, use **Settings → Backup Data** and save the file outside the app.
2. Check that the backup file exists and is not empty.
3. Record your card details separately. Cards and the PIN are **not** included in backups.
4. Only then uninstall, install the new APK and use **Settings → Restore from backup**.

Every version from v3.1.1 on shares the current release certificate, so updates from v3.1.1 onwards install in place.

</details>

The [install guide](https://thunder.cloudgrains.com/download/) also explains how to verify the file.

## Privacy and security

- **No account, ads, analytics or tracking.** There is no Thunder Wallet server.
- **One network request.** The app checks GitHub for a newer version, at most every six hours, and sends no wallet data.
- **Cards in secure storage.** Card numbers and CVVs are encrypted with a key held by the Android Keystore. Hardware backing depends on your phone.
- **Optional app PIN.** It adds biometric unlock, longer waits after repeated wrong PINs, and a lock after 30 seconds in the background.
- **Screenshots blocked** across the whole app, and Android's automatic cloud backup is turned off.
- **Backups are plain files.** They are not encrypted, so keep them private. Cards and the PIN are never included.

No app can guarantee absolute security, and a rooted or compromised phone weakens any app's protection. [What is stored and where](https://thunder.cloudgrains.com/privacy/)

### What it does not do

Thunder Wallet is **not a cryptocurrency or Lightning wallet**. It does not connect to banks, move money, convert currencies or sync between devices. There is no iPhone version.

## Build it yourself

| Part | Built with |
|---|---|
| App | React Native 0.88, Expo SDK 58 |
| Navigation | React Navigation |
| Storage | AsyncStorage, and expo-secure-store for cards |
| Text recognition | ML Kit, on the device |
| Reminders and biometrics | expo-notifications, expo-local-authentication |
| Releases | GitHub Actions, signed APK |

```bash
git clone https://github.com/iamtejas23/thunder-wallet.git
cd thunder-wallet
npm install
npm test
npx expo start --clear
```

Press `a` once Metro is ready to open the app on a connected Android device or emulator.

<details>
<summary><b>Project structure</b></summary>
<br>

```text
thunder-wallet/
├── App.js, MainApp.js      # App entry, tabs and main screens
├── *Screen.js              # Bills, cards, settings, PIN, onboarding, support
├── SmartCaptureModal.js    # Review screen for captured payments
├── capture/                # Reads payment messages and screenshots
├── modules/thunder-ocr/    # On-device text recognition (native module)
├── tests/                  # Run with npm test
├── docs/                   # Website, generated from scripts/website
├── scripts/                # Release and website tools
├── marketing/              # Launch copy and social images
└── .github/workflows/      # APK builds and website checks
```

</details>

<details>
<summary><b>Build and sign a release APK</b></summary>
<br>

One command bumps every version field, commits, tags, and pushes — CI builds the APK and publishes it to GitHub Releases:

```bash
npm run release              # patch: 1.0.71 → 1.0.72
npm run release -- minor     # 1.0.71 → 1.1.0
npm run release -- major     # 1.0.71 → 2.0.0
npm run release -- 1.2.0     # explicit version
```

This updates `app.json`, `package.json`, `package-lock.json`, and `android/app/build.gradle` (`version` + `versionCode`), then creates tag `vX.Y.Z` and pushes. Settings and the APK always show the same version.

Add `release-notes/X.Y.Z.md` with a few "What is new" lines before you tag. Once the release is published, the **Website publish** workflow updates the download page by itself.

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

</details>

<details>
<summary><b>iOS build (experimental)</b></summary>
<br>

There is no supported or distributed iOS version. These commands are for local experiments only.

```bash
# Simulator build — no Apple Developer account needed
npx eas-cli build --platform ios --profile simulator

# Real device / TestFlight — requires Apple Developer account ($99/yr)
npx eas-cli build --platform ios --profile preview
```

</details>

<details>
<summary><b>Work on the website</b></summary>
<br>

The marketing site in [`docs/`](docs/) is served by GitHub Pages at <https://thunder.cloudgrains.com/>. Pages are generated from [`scripts/website/pages/`](scripts/website/pages/):

```bash
python3 scripts/website/build_site.py      # regenerate docs/*.html and sitemap.xml
python3 scripts/website/validate_site.py   # SEO: titles, descriptions, headings, links, canonicals, sitemap, robots
npm test                                   # includes calculator unit tests
```

The **Website SEO** workflow (`.github/workflows/website-seo.yml`) runs both scripts on every pull request and push to `master` that touches the site, and fails if `docs/` is out of date or a check fails. New public pages go in `REQUIRED_PATHS` in `validate_site.py`.

When a new version is released, update `RELEASE` in `scripts/website/build_site.py` (version, date, APK URL, SHA-256, size), then rebuild. Marketing copy and launch drafts are in [`marketing/`](marketing/).

</details>

## Contributing

Bug reports, ideas and pull requests are welcome. [Open an issue](https://github.com/iamtejas23/thunder-wallet/issues) to start, and leave out personal financial data and card details. Run `npm test` before you open a pull request.

If Thunder Wallet helps you, a star on this repository or a [coffee](https://buymeacoffee.com/tsmane8787t) supports the work.

## License

- **Source code:** MIT License, Copyright (c) 2024–2026 Tejas Mane. See [LICENSE](LICENSE).
- **Brand assets are excluded.** The MIT License does not give permission to reuse the Thunder Wallet name, logos, app and launcher icons, favicons, splash screens or promotional artwork. They are not covered by the MIT grant, and all rights are reserved. [TRADEMARKS.md](TRADEMARKS.md) sets out the full scope and lists the asset paths. If you publish a fork or modified build, replace these assets with your own.
- **Third-party components** (npm packages, Android libraries, fonts and icons) keep their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The Android app also includes some proprietary Google Play services libraries, which are listed there.

<a href="https://github.com/iamtejas23/thunder-wallet/releases/latest"><img src=".github/readme/closing.png" alt="Your turn. Log one expense. Download Thunder Wallet for Android." width="100%"></a>

<p align="center">Built by <a href="https://github.com/iamtejas23">@iamtejas23</a></p>
