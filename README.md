# OpenLex

OpenLex is an independent, client-side multilingual dictionary and language-learning web application. It uses a Wikipedia-inspired reading interface and is not affiliated with PONS or Wikipedia. The project has no application backend.

**Current status:** Gate 7 — Trainer complete. Release hardening (Gate 8) is in progress. Dictionary lookup is live against Wiktionary; `/verb-tables` opens normalized, accessible conjugation and declension tables with form-of lemma links, missing-table explanations and source attribution; `/dictionaries` lists only provider-capability-valid language pairs with coverage and limits plus term-preserving and reverse-pair links. Free-form text translation runs in-browser against MyMemory by default or a locally configured LibreTranslate-compatible endpoint, and the phrasebook offers curated CC0 English/German source packs with on-demand, cached machine translation. `/saved` provides a browser-only library with an optional local profile, saved lexical snapshots, favorites, collections, tags, notes, filters, versioned JSON backup export/import and separate confirmed clear actions; `/recent` lists successful dictionary and text-translation history with fresh lookup links and delete/clear controls. `/learn` provides a local vocabulary trainer with decks, normalized cards from saved senses/examples/phrases, SM-2-style spaced repetition, flashcard/multiple-choice/typed/listening review modes, daily goal, streak and statistics, and version 3 JSON backups; all trainer data is stored in IndexedDB. If IndexedDB is unavailable, the app warns clearly and remains usable in memory until reload. Release hardening remains planned until Gate 8 is approved. See [`criteria.md`](./criteria.md) for the complete acceptance checklist and gate log.

## Development

```bash
npm install
npm run dev
```

Checks:

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run test:e2e:live
```

`npm run test:e2e` uses mocked providers and local browser checks. `npm run test:e2e:live` makes the real browser CORS proof against Wiktionary and MyMemory from the app origin and therefore needs network access.

`npm run preview` serves the production build at `http://127.0.0.1:4173`.

## Static hosting and deep links

The app uses clean browser routes, so a host must return `/index.html` for unknown paths. No server code is involved.

- **Netlify / Cloudflare Pages:** `public/_redirects` is copied to `dist/_redirects` and provides the SPA fallback.
- **GitHub Pages (custom domain or user site):** `public/404.html` preserves the route, query and hash and redirects into the shell, where `legacyRedirectTarget()` restores the clean path before routing.
- **GitHub Pages project site** (`https://name.github.io/repo/`): set `segmentsToKeep = 1` in `public/404.html`. A project subpath also requires setting Vite's `base` and the router basename consistently in a later deployment change; the current build targets a root origin.
- **Vite preview:** provides the SPA fallback automatically and is what the end-to-end suite verifies.

`public/_redirects` rule:

```text
/* /index.html 200
```

## Project shape

- `criteria.md` — requirements, evidence and approval gates.
- `src/data/languages.ts` — single language registry (slugs, scripts, direction, provider-ready codes, speech locales and capability flags).
- `src/data/directory.ts` — provider-capability-valid language-pair directory with coverage and limits.
- `src/lib/db/preferences.ts` — versioned IndexedDB preferences with validation and local-store fallback.
- `src/app/` — router, preference provider, shell, legacy redirect decoder and error boundaries.
- `src/components/` — original brand mark, search, appearance controls, page tabs, notices, shared inflection tables, source attribution and icon primitives.
- `src/features/` — home, dictionary, verb tables, dictionary directory, text translation, phrasebook, saved library, recent history, vocabulary trainer, not-found and planned-route pages for the current gate.
- `src/lib/translation/` — UTF-8-aware chunking and reconstruction, bounded-concurrency translation sessions, cancellation/retry, and provider-scoped IndexedDB caching.
- `src/lib/db/` — schema v6 local-store abstraction with memory fallback and repositories for preferences, optional profile, saved items, collections, lookup/translation history, trainer decks/cards/reviews, JSON backup/import, cache and custom provider settings.
- `src/lib/trainer/` — pure SM-2-style scheduler, typed-answer policy checks, multiple-choice generation, listening capability and review statistics.
- `src/styles/` — light/dark design tokens, Wiki-inspired typography, responsive shell and page layouts.
- `e2e/` — Playwright foundation, dictionary, verb-table/directory, translation, phrasebook, local-library and trainer checks, including axe accessibility scans, RTL/wide-table checks, backup/import, storage-unavailable and trainer review-mode flows, desktop/mobile layout assertions and screenshots.
