# Reddit launch draft

## Before posting

- Read each subreddit's rules. Many allow self-promotion only on set days or in set threads, or require a history of normal participation. A removed post or ban hurts more than it helps.
- Post as yourself, say you are the developer, and stay to answer questions.
- Do not post the same text to many subreddits at once.
- Communities that require an OSI-approved licence (for example F-Droid-focused ones) are not appropriate until a LICENSE file is added.

Candidate communities (check rules first): r/androidapps, r/Android (self-promotion threads only), r/privacy-adjacent app threads, r/budget, r/personalfinanceuk and r/eupersonalfinance (only if self-promotion is allowed; otherwise share in relevant discussions when it genuinely helps).

## Draft post

**Title:** I made a free, offline expense tracker for Android: no account, no cloud, no ads

Hi all, I'm the developer of Thunder Wallet, a budgeting app I built because I didn't want my spending history on someone else's server.

**What it does**
- Track income and expenses with categories, search and filters
- Monthly budget, category budgets and a daily limit
- Recurring bills with reminders the day before and on the due date
- Analytics: category breakdown, spending heatmap, comparison with last month, what-if simulator
- Import CSV statements exported from your bank, and export to CSV or PDF
- Card vault (Android secure storage, revealed only after biometric or device-credential checks), optional PIN lock, screenshots blocked

**What it doesn't do**
- No bank sync (CSV import is manual), no currency conversion, no cloud backup, no iOS
- It's an APK on GitHub Releases, not on Google Play

**Privacy:** everything stays on the phone. The only network call is a check on GitHub for a newer version. No analytics SDK, no ads. Details: https://thunder.cloudgrains.com/privacy/

Download and install guide (Android 10+): https://thunder.cloudgrains.com/download/
Source: https://github.com/iamtejas23/thunder-wallet

I'd really appreciate feedback, especially if your bank's CSV export doesn't import cleanly. Happy to answer anything.
