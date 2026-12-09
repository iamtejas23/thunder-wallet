# Localization plan (German, French, Spanish)

The site is English-only today, and there are no empty language folders. Add a language only when a **complete, human-reviewed** translation exists. Do not use automatic machine translation without native review.

## URL structure

```
/                    English (x-default)
/de/                 German       /de/funktionen/ … or keep English slugs: /de/features/
/fr/                 French
/es/                 Spanish
```

Keep the same slugs as English (`/de/features/`, `/de/guides/csv-expense-tracking/`) unless a native speaker recommends localized slugs. Same slugs make maintenance simpler.

## Builder changes when the first translation lands

1. Put page sources in `scripts/website/pages/<lang>/` with the same file names as the English sources.
2. Add `"lang"` to the metadata. The builder must set `<html lang="de">`, `og:locale` (`de_DE`, `fr_FR`, `es_ES`) and `inLanguage` in JSON-LD.
3. Translate the UI strings in the header and footer (nav labels, footer headings, legal line).
4. Emit **reciprocal hreflang** tags on every language version of a page, including itself:
   ```html
   <link rel="alternate" hreflang="en" href="https://thunder.cloudgrains.com/features/">
   <link rel="alternate" hreflang="de" href="https://thunder.cloudgrains.com/de/features/">
   <link rel="alternate" hreflang="x-default" href="https://thunder.cloudgrains.com/features/">
   ```
   Only list a language for a page if that page exists in that language.
5. Add the translated URLs to `sitemap.xml`. Optionally add `xhtml:link` alternates there instead of in the HTML, but use one method only.
6. Add a visible language switcher (plain links, not a dropdown that needs JavaScript). **Never redirect by IP address or browser language.**
7. Extend `validate_site.py` to check that hreflang links are reciprocal and point to existing pages.

## Content notes for Europe

- Currency examples: use € for DE/FR/ES pages. The app displays EUR but does not convert.
- CSV guide (DE): mention semicolon-separated exports and `TT.MM.JJJJ` dates, and that they must be converted. Common German headings are *Buchungstag* → Date and *Betrag* → Amount.
- Debt help references: Schuldnerberatung (DE), "Point conseil budget" (FR) and the local consumer agencies (ES). Have native reviewers verify these.
- The in-app UI is English only. Say so on translated pages until the app itself is localized.
