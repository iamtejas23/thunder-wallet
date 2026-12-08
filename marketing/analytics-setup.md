# Analytics and measurement setup

Goal: understand whether the website helps people find and download Thunder Wallet, **without** invasive tracking. The website currently has **no analytics, cookies or third-party scripts**. The privacy page says so and promises an update before any statistics are switched on.

## 1. Google Search Console (no code on the site needed)

The existing verification tag (`google-site-verification`) is kept on the homepage.

1. Open https://search.google.com/search-console and confirm the property `https://thunder.cloudgrains.com/` (or add a Domain property via DNS TXT on `cloudgrains.com`).
2. **Sitemaps** → submit `https://thunder.cloudgrains.com/sitemap.xml`.
3. **URL Inspection** → request indexing for `/`, `/features/`, `/download/`, `/privacy/`, `/tools/` and `/guides/`.
4. After 2–4 weeks, check **Performance** (queries, countries: UK, IE, DE, NL), **Pages** (indexing problems) and **Core Web Vitals**.
5. Also consider **Bing Webmaster Tools**. It can import the Search Console property, and Bing powers other search engines used in Europe.

## 2. Privacy-friendly visitor statistics (optional)

Choose one of these. Both are cookie-free and do not store personal data. Under GDPR and the ePrivacy rules, many regulators accept cookieless, aggregate statistics without consent, but check your own situation. **Do not add Google Analytics** without a consent review and a cookie banner.

| Option | Cost | Setup |
|---|---|---|
| Plausible (EU-hosted) | Paid subscription, or self-hosted | Add `<script defer data-domain="thunder.cloudgrains.com" src="https://plausible.io/js/script.outbound-links.js"></script>` |
| Umami | Free if self-hosted; also a hosted plan | Add `<script defer src="https://YOUR-UMAMI/script.js" data-website-id="…"></script>` |

To add a script, put it in the `<head>` template in `scripts/website/build_site.py`, rebuild, then:
- update `/privacy/` ("This website" section) to name the tool and what it counts;
- add the tool's host to `ALLOWED_EXTERNAL_HOSTS` in `scripts/website/validate_site.py`.

### Download-click events

Every download button already has a `data-download="<location>"` attribute, such as `hero`, `download-main` or `guide-csv`.
- **Plausible:** the `outbound-links` script variant records clicks to github.com automatically as "Outbound Link: Click" with the URL. For per-button names, add a small handler that calls `plausible('Download', {props: {location: el.dataset.download}})`.
- **Umami:** add `data-umami-event="download" data-umami-event-location="hero"` attributes (they can be generated from the existing `data-download` value in the builder).

## 3. GitHub Releases download counts (no tracking)

GitHub counts each APK download. Check it at any time:

```bash
gh api repos/iamtejas23/thunder-wallet/releases \
  --jq '.[] | {tag: .tag_name, downloads: ([.assets[].download_count] | add)}'
```

Record the numbers weekly in a spreadsheet to see trends after launches or posts.

## 4. What the numbers mean

| Metric | Source | What it is not |
|---|---|---|
| Website visits | Plausible or Umami | Not people interested in the app; includes bots and repeat visits |
| Download clicks | Website events | Not completed downloads (a user may cancel) |
| APK downloads | GitHub `download_count` | Not installs. It includes repeat downloads, crawlers, and in-app update downloads from existing users |
| Installs | Not measured | The app has no telemetry, so installs cannot be counted |
| Active users | Not measured | Not available by design. Do not add telemetry without updating the privacy page and asking users |

When reporting, say "APK downloads" rather than "users" or "installs".

## 5. Not recommended

- Fingerprinting, IP logging or session recording.
- Adding analytics or crash reporting to the **app**. It would contradict the "no tracking" promise.
- Buying reviews, ratings or traffic.
