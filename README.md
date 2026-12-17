# OpenLex

OpenLex is an independent, client-side multilingual dictionary and language-learning web application. It uses a Wikipedia-inspired reading interface and is not affiliated with PONS or Wikipedia. The project has no application backend.

**Current status:** Gate 3 — dictionary experience complete (awaiting gate approval). Dictionary lookup is live against Wiktionary; text translation, conjugation browsing, phrasebook, library pages and the trainer remain planned until their gates are approved. See [`criteria.md`](./criteria.md) for the complete acceptance checklist and gate log.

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
- `src/data/languages.ts` — single language registry (slugs, scripts, direction, provider-ready codes and speech locales).
- `src/lib/db/preferences.ts` — versioned IndexedDB preferences with validation.
- `src/app/` — router, preference provider, shell, legacy redirect decoder and error boundaries.
- `src/components/` — original brand mark, search, appearance controls, page tabs, notices and icon primitives.
- `src/features/` — home, not-found and planned-route pages for the current gate.
- `src/styles/` — light/dark design tokens, Wiki-inspired typography, responsive shell and page layouts.
- `e2e/` — Playwright foundation checks, including axe accessibility scans and static-route reloads.
