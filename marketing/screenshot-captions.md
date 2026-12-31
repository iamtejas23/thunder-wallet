# Screenshots: shot list and captions

Real screenshots for Google Play are in [play/listing/](play/listing/), made as described in [play/README.md](play/README.md). The website and the main README still use labelled illustrations.

## How to capture them safely

Thunder Wallet blocks screenshots app-wide (`FLAG_SECURE`). Do **not** change that in production code. Instead:

1. Run the **Play screenshots** workflow on GitHub. It photographs the published app from outside a throwaway emulator, so the block stays on.
2. Never use your real phone or real data. Create **dummy data only**: placeholder names such as "RAHUL SHARMA", round fictional amounts and test card numbers such as `4111 1111 1111 1111`.
3. Capture at 1080×2400 (or the phone's native size), in dark theme, with a clean status bar (full battery, no notifications).
4. Save as PNG, then convert to WebP for the website in `docs/assets/img/screenshots/` with `width` and `height` attributes in the HTML.

## Shot list and captions

| # | Screen | Caption (≤ 60 characters) | Alt text |
|---|---|---|---|
| 1 | Dashboard with balance and month summary | Your month at a glance, fully offline | Thunder Wallet dashboard showing balance, income and expenses for the month |
| 2 | Add transaction sheet with categories | Log an expense in seconds | Add-transaction screen with amount field and category buttons |
| 3 | Analytics, category breakdown | See exactly where your money goes | Analytics tab with a category breakdown chart |
| 4 | Analytics, heatmap or simulator | Spot patterns and test what-ifs | Calendar heatmap of daily spending |
| 5 | Bills tab with Upcoming / Due soon / Paid | Never miss a bill again | Bills list showing upcoming, due-soon and paid bills |
| 6 | Budgets and savings goal progress | Budgets and goals that keep you on track | Category budget bars and a savings goal progress bar |
| 7 | Activity tab with CSV import / export buttons | Import bank CSVs. Export CSV and PDF | Activity list with search, filters and import and export buttons |
| 8 | Card vault (masked numbers) | Cards in an on-device vault | Card vault with masked card numbers |
| 9 | Settings privacy section | No account. No cloud. No ads. | Settings showing storage, offline and data-sharing details |

Rules: show masked card numbers only, use no real names, merchants or balances, and add nothing that is not in the app (no fake notifications, ratings or bank logos).
