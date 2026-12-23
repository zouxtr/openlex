# OpenLex completion criteria

This checklist is the source of truth for whether OpenLex is complete. An item is checked only after its verification has passed and evidence is recorded in the gate log. A file or component existing is not completion.

Status: `[ ]` not verified · `[~]` in progress with an open issue · `[x]` verified

Rules:

- Work stops after each gate for explicit user approval. Do not start the next gate early.
- If a constraint or provider makes an approach invalid, stop and record the decision before changing direction.
- Keep only verified gates checked; unresolved limitations remain documented.
- Never add PONS content, marks, or fake account/shop/subscription functionality.

## Gate 1 — Foundation and design

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| FND-01 | Static Vite + React + TypeScript project builds without a server runtime, serverless function, proxy, or bundled secret. | Production build inspection; package and source audit | [x] |
| FND-02 | The app uses clean routes for the shell and all planned sections, with an explicit not-found route. | Router test; route smoke test | [x] |
| FND-03 | Static hosting SPA fallback is documented and verified so deep links reload correctly; installed PWA has a shell navigation fallback. | Deployment config/build inspection; deep-link preview check | [x] |
| FND-04 | One central language registry defines display names, URL slugs, provider-ready codes, script direction, speech locale, and capability flags. | Unit tests for lookup/validation; no duplicate language tables in components | [x] |
| FND-05 | Supported PONS-style language pairs are represented as data without claiming a translation engine is configured yet; invalid slugs resolve to a useful route error. | Registry unit test; invalid-pair route check | [x] |
| FND-06 | A Wikipedia-inspired app shell exists with wordmark, primary search area, language-pair picker, navigation rail, article tabs where relevant, and attribution footer. | Component test; desktop browser inspection | [x] |
| FND-07 | Light visual tokens match the intended encyclopedic look: white reading surface, quiet gray chrome, restrained blue links, serif headings, sans body text, thin rules, no card dashboard. | Screenshot inspection; computed-style spot check | [x] |
| FND-08 | Dark mode is implemented for every shell/home element and maintains readable contrast. | Automated contrast check or token audit; dark screenshot | [x] |
| FND-09 | Text-size appearance control works independently of theme and persists only on this device; visible theme changes are announced where needed. | Component test; reload persistence check | [x] |
| FND-10 | Desktop layout has a stable reading column and collapsible navigation; mobile collapses navigation and pair picker without horizontal page overflow. | Playwright desktop/mobile checks; screenshot inspection | [x] |
| FND-11 | Keyboard baseline works: skip link, logical focus order, visible focus, operable menu/search/theme controls, pure-URL route not-found notice. | Keyboard Playwright flow; accessibility inspection | [x] |
| FND-12 | Semantic landmarks, headings, live regions, reduced-motion handling, and RTL layout direction are supported in the shell. | Accessibility tree/component tests; RTL screenshot test | [x] |
| FND-13 | Home page explains what OpenLex is, is independent of PONS/Wikipedia, offers real navigation links, and never presents unfinished sections as available features. | Browser inspection; copy review | [x] |
| FND-14 | Placeholder routes for later gates render honest "planned/not yet available" notices and cannot be mistaken for working features. | Route smoke test; copy review | [x] |
| FND-15 | An error boundary renders a recoverable route-level error state; no raw stack trace is exposed in production. | Component test; production preview trigger | [x] |
| FND-16 | No PONS/Wikimedia protected marks are used; the OpenLex brand mark is original inline SVG. | Source/image audit | [x] |

## Gate 2 — Data foundation and security

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| DATA-01 | Provider contracts for translation and lexical data isolate vendor details from UI components. | Type-level test; provider unit tests | [x] |
| DATA-02 | Browser CORS for Wiktionary and MyMemory is proven in a real browser before dependent UI is built. If MyMemory blocks browser calls, work stops and no proxy is added. | Live browser network/CORS smoke test; gate log decision | [x] |
| DATA-03 | HTTP wrapper handles timeouts, cancellation, bounded retries for transient failures only, and normalizes network/quota/configuration/provider errors. | Unit tests with mocked responses including HTTP 200 error bodies | [x] |
| DATA-04 | Identical in-flight reads are coalesced; suggestions cancel superseded requests; Wikimedia/translation concurrency and debounce limits are enforced. | Unit/component tests; request-count assertions | [x] |
| DATA-05 | API response cache is keyed by source/provider/language/text, TTL-aware, version-scoped, bounded, selectable for clearing, and never stores raw remote HTML. | Repository tests; cache invalidation test | [x] |
| DATA-06 | Remote Wiktionary HTML is sanitized with an allowlist before rendering or extraction: no scripts, event handlers, inline styles, forms, iframes, or untrusted media origins. | Sanitizer fixture tests for malicious markup | [x] |
| DATA-07 | Internal Wikimedia links are rewritten only when a valid target route exists; external links are labelled and opened safely with no opener. | DOM transform tests | [x] |
| DATA-08 | Media is allowed only from trusted Wikimedia origins and has a graceful unavailable state; no untrusted `data:`/remote URLs are accepted. | Sanitizer/media tests | [x] |
| DATA-09 | Language detection flags short/uncertain input for user confirmation and never submits an unresolved source language. | Detector threshold tests; translation form test | [x] |
| DATA-10 | Optional custom translation provider config stores endpoint/key locally only, tests configuration explicitly, sends no key in a URL, and explains local visibility. | Settings validation tests; request inspection | [x] |
| DATA-11 | IndexedDB failure (blocked/private/quota) falls back to in-memory state with a persistent user-visible warning. | Storage-failure tests | [x] |
| DATA-12 | Normalized lexical models represent title, language, pronunciation/audio, etymology, parts of speech, genders/labels, numbered senses, examples, relations, translations, inflections, and source revision. | Model/schema tests | [x] |
| DATA-13 | Only normalized entries and user state are persisted; imported JSON is schema-validated and rejects unknown/untrusted shapes. | Backup round-trip and malformed-import tests | [x] |
| DATA-14 | PWA cache versioning is tied to app release and old response caches do not leak across incompatible builds. | Build/version test; service-worker inspection | [x] |

## Gate 3 — Dictionary

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| DICT-01 | Search is case-preserving, supports Unicode/diacritics and script input, offers debounced source-language suggestions, and handles empty/no-result/error states. | Unit tests; lookup browser flow | [x] |
| DICT-02 | Entry page loads via `/translate/:source-:target/:term?`, follows redirects, selects the requested language section, and gives useful missing-language/page states. | Fixture tests; real route acceptance | [x] |
| DICT-03 | Entry output is built from a fixture-tested extractor for direct entries, redirects, form-of entries, multiple languages, and conjugation tables; unrecognized sections retain a readable sanitized fallback. | Captured-response fixture tests; browser inspection | [x] |
| DICT-04 | Bilingual entry presents part of speech, gender, usage labels, numbered senses, examples, phrases, relations, inflections, and sense-level translations without cross-sense merging. | Entry component tests; Haus/house acceptance | [x] |
| DICT-05 | English-involving pairs use Wiktionary evidence directly; non-English pairs show source definitions plus a separately badged machine translation and never present it as a dictionary sense. | Fixture/component tests for de-en, en-de, and fr-de | [x] |
| DICT-06 | Translation panel handles loading, successful, missing, quota/offline/provider errors and retry without hiding the lexical entry. | Component/network-state tests | [x] |
| DICT-07 | Pronunciation shows IPA and Wikimedia audio when available; browser speech is a clearly labelled fallback with unavailable-voice handling. | Component tests; media fallback check | [x] |
| DICT-08 | Synonym/antonym and relation links perform a new lookup in the correct language/pair when valid. | Link-transform/component tests | [x] |
| DICT-09 | Monolingual view can be selected without losing the term/pair and is labelled as Wiktionary-derived, not PONS or official spelling authority. | Route/component test | [x] |
| DICT-10 | Every entry includes source/revision attribution and CC BY-SA notice; no copyrighted PONS text is present. | DOM/copy audit; fixture review | [x] |
| DICT-11 | Save-sense/example/phrase actions pass a normalized snapshot to the local library and trainer; no duplicate save corruption occurs. | Repository integration tests; UI flow | [x] |
| DICT-12 | Entry text respects `lang`/`dir` for scripts, German case, and right-to-left languages; wide tables are keyboard-scrollable. | Component tests; RTL screenshot | [x] |
| DICT-13 | Missing/unavailable remote sections never fabricate content; a link to the original Wiktionary page is always available. | Error/empty-state tests | [x] |

## Gate 3/4 — Text translation and phrasebook

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| TEXT-01 | `/text/:source-:target` supports source/target selection, swap, clear, character count, and auto-detect confirmation before sending. | Component tests; browser flow | [x] |
| TEXT-02 | Chunking splits by sentence/word boundaries to at most 450 UTF-8 bytes and reconstructs exact line breaks/whitespace/punctuation. | Property-style boundary tests with multibyte and emoji text | [x] |
| TEXT-03 | Translation displays progress, can be cancelled while chunks are pending, and cannot submit duplicate overlapping jobs. | Async unit/component tests | [x] |
| TEXT-04 | Translation result has copy, speak/stop, provider badge, machine-translation notice, and local usage estimate; estimate is labelled non-authoritative. | Component tests; copy audit | [x] |
| TEXT-05 | Quota responses are not retried; network/provider failures offer retry where safe; cancellation aborts in-flight requests. | Provider tests with mocked errors | [x] |
| TEXT-06 | Cached successful segments are reused and counted as cached, not as new provider usage. | Cache/provider test | [x] |
| TEXT-07 | Translation history records only successful jobs with pair/text/result metadata and can be deleted from the library. | Integration test | [x] |
| TEXT-08 | Optional voice input appears only when supported and fails gracefully; no remote speech API is added. | Capability test; browser check | [x] |
| TEXT-09 | Mobile layout stacks input/result without horizontal overflow; desktop uses readable side-by-side panes. | Playwright desktop/mobile screenshots | [x] |
| PHRASE-01 | Phrasebook provides categories and reusable source phrase packs with clear attribution/licence. | Content audit; route test | [x] |
| PHRASE-02 | Target phrases are generated via the current configured provider, cached, and clearly labelled machine-translated. | Provider/component tests | [x] |
| PHRASE-03 | Phrase actions support copy, speak, save and add-to-trainer without duplication. | Integration tests | [x] |

## Gate 5 — Conjugation and directory

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| VERB-01 | `/verb-tables/:language/:verb?` searches and opens verbs for languages whose entries provide inflection tables. | Fixture tests; browser flow | [x] |
| VERB-02 | Conjugation tables are normalized into accessible rows/columns, work in RTL/wide layouts, and retain source attribution. | Extractor tests; accessibility check | [x] |
| VERB-03 | Form-of queries surface and link to the lemma; missing tables show an explanation rather than invented forms. | Fixture/component tests | [x] |
| DIR-01 | `/dictionaries` lists only provider-capability-valid language pairs with coverage/limits stated. | Registry/render tests | [x] |
| DIR-02 | Pair switching preserves the term where safe and reverse-pair links work. | Component tests | [x] |
| DIR-03 | Nearby-title browsing appears only when provided by the relevant language edition; otherwise it is omitted with no false claims. | Provider tests | [x] |

## Gate 6 — Local library

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| LIB-01 | Optional local profile and preferences persist in IndexedDB under this browser only; no sign-in or sync exists. | Repository test; reload check | [x] |
| LIB-02 | Search/lookup history records successful actions, avoids duplicates from refresh, and supports open/delete/clear. | Integration tests | [x] |
| LIB-03 | Saved entries, favorites, collections, tags and notes can be created, edited, filtered and deleted. | Repository/component tests | [x] |
| LIB-04 | Library shows the correct language/sense/example snapshot and links back to a fresh lookup. | Component tests | [x] |
| LIB-05 | Export produces a versioned JSON backup including only user-owned records and normalized lexical snapshots; secrets/provider keys are excluded. | Export test | [x] |
| LIB-06 | Import validates schema/version, reports counts, handles conflicts explicitly, and leaves existing data intact on failure. | Malformed/round-trip tests | [x] |
| LIB-07 | Clear-history, clear-cache and clear-all are separate confirmed actions with accurate descriptions. | Component tests | [x] |
| LIB-08 | Storage-unavailable mode remains usable in memory and visibly warns that state will disappear on reload. | Forced-failure test | [x] |

## Gate 7 — Trainer

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| TRAIN-01 | Cards can be created from dictionary senses, examples and phrases into a chosen/default deck with normalized front/back/context/audio fields. | Integration tests | [ ] |
| TRAIN-02 | Decks support create, rename, view, suspend/delete cards and show due/new counts accurately. | Repository/UI tests | [ ] |
| TRAIN-03 | Scheduling is a pure, tested SM-2-style algorithm with again/hard/good/easy outcomes, due dates, lapses and a reset path. | Scheduler unit tests | [ ] |
| TRAIN-04 | Flashcard review shows prompt/answer, ratings, progress, keyboard controls and a completion state. | Component/Playwright flow | [ ] |
| TRAIN-05 | Multiple-choice review uses valid distractors from locally saved cards, never duplicates, and handles insufficient-distractor cases. | Pure generator/component tests | [ ] |
| TRAIN-06 | Typed-answer review handles case, punctuation, Unicode composition and accent policy without marking near-misses as identical incorrectly. | Answer-check unit tests | [ ] |
| TRAIN-07 | Listening review is offered only with playable retained audio/fallback that is labelled; unavailable mode is blocked clearly. | Capability/component tests | [ ] |
| TRAIN-08 | Daily goal, streak and review statistics derive from stored reviews and remain consistent after reload. | Pure/statistics tests | [ ] |
| TRAIN-09 | Trainer survives reload with IndexedDB and degrades honestly when storage is unavailable. | Persistence/forced-failure tests | [ ] |
| TRAIN-10 | Trainer saves/updates cards without duplicates when invoked twice or from imported data. | Integration/import tests | [ ] |

## Gate 8 — Release hardening

| ID | Acceptance criterion | Verification | Status |
|---|---|---|---|
| REL-01 | `/about` and `/sources` accurately explain scope, non-affiliation, data sources, licences/attribution, privacy, quotas, local-only storage and limitations. | Copy audit; route tests | [ ] |
| REL-02 | `/settings` covers theme, text size, default pair, daily goal, translation provider, cache/storage and data management with validation. | Component tests | [ ] |
| REL-03 | Offline behavior is truthful: app shell/readable cached entries work; network-dependent actions show offline state; service worker updates are controlled. | Playwright offline tests; SW inspection | [ ] |
| REL-04 | Complete WCAG-oriented pass: landmarks, headings, labels, keyboard, focus return, dialogs, live regions, contrast, reduced motion, zoom/text resize and RTL. | Automated accessibility scan plus manual keyboard/screen-reader spot check | [ ] |
| REL-05 | Performance/network audit shows bounded request counts, debounce/abort, cached repeat lookups, no accidental third-party calls, and no external font/tracker dependencies. | Request log; bundle audit | [ ] |
| REL-06 | Production build has valid manifest, icons, service worker and static rewrite/404 files for documented hosts. | Build artifact inspection; preview checks | [ ] |
| REL-07 | Unit suite covers chunking, reconstruction, detection confidence, Wiktionary extractors, sanitization, errors/cache, storage/import, scheduler and answers. | `npm test` result recorded | [ ] |
| REL-08 | Deterministic Playwright suite covers routes, lookup, text translation, trainer, library, export/import, offline/error states, mobile and keyboard. | `npm run test:e2e` result recorded | [ ] |
| REL-09 | Separately marked live smoke test confirms browser CORS and one real lookup/translation without any backend/proxy. | Live smoke run result recorded | [ ] |
| REL-10 | No PONS content/branding, bundled dictionary corpus, server runtime, proxy, key, unverified claim, or nonfunctional fake feature ships. | Source/build/network audit | [ ] |
| REL-11 | Final typecheck, tests, production build and preview pass after all changes. | Commands and outputs recorded | [ ] |

## Explicitly out of scope (must not be added)

| ID | Boundary | Status |
|---|---|---|
| OUT-01 | PONS licensed editorial dictionary text, audio, examples and editorial verification | [x] excluded by plan |
| OUT-02 | PONS/Wikimedia trademarks and logos | [x] excluded by plan |
| OUT-03 | PONS accounts, subscription/PONS Pur, ads/tracking, shop, apps, newsletter and social feeds | [x] excluded by plan |
| OUT-04 | PONS API, server functions, database servers, proxies and shared private keys | [x] excluded by plan |
| OUT-05 | Nonfunctional lookalike login, shop or subscription pages | [x] excluded by plan |

## Gate log

Record each gate's result here before requesting approval. Include commands/checks run, items left unchecked, known limits and explicit approval.

| Gate | Date | Result and evidence | Open items / limits | User approval |
|---|---|---|---|---|
| 1 — Foundation and design | 2026-12-17 | **PASS.** Typecheck clean; `npm test` 5 files / 23 tests passed; production build clean with 19 PWA precache entries; `npm run test:e2e` 20 tests across desktop and mobile: 17 passed and 3 intentional project-specific skips. Axe WCAG A/AA scans returned zero violations in light and dark modes with large text. Verified deep-link reload, PWA offline shell, IndexedDB appearance/pair persistence, mobile drawer focus/inert/Escape, desktop rail collapse persistence, skip link, RTL requested-term direction, reduced motion, invalid routes, and all planned route smoke checks. Reviewed screenshots for desktop light/dark, collapsed rail, mobile home, settled drawer and pair popup. Production dependency audit reports zero vulnerabilities. Static fallback documented and tested via `_redirects`, `404.html` decoder tests and preview reload. | Gate 2+ unchecked at that point. Provider capabilities remain `unverified` until the browser CORS proof. Root-origin build only; GitHub project subpaths still need coordinated base/basename setup. Four moderate advisories remain in the dev-only VitePWA/Workbox build chain; production dependencies are clean. | **Approved by user in chat; Gate 2 started** |
| 2 — Data foundation and security | 2026-12-17 | **PASS.** Browser CORS proof decision: both providers are directly browser-callable with no proxy. `action=opensearch` must be its own action (not under `action=query`), and `action=parse` uses legacy `format=json` (formatversion=2 returned an HTML API page); corrected live test passed with CORS 200 responses for suggestions, parse (`Haus`, revision present) and MyMemory (`responseStatus` 200, translated text). Added provider contracts, HTTP wrapper, bounded limiter, coalescing, debounced/cancellable suggestions, release-scoped bounded cache, sanitizer/link/media boundary, audio unavailable state, detection plus confirmed source-resolution gate, local-only custom provider settings, strict normalized lexical model, backup/import validation, storage fallback warning, and release-scoped Workbox cache ID `openlex-0.1.0`. Typecheck clean; `npm test` 21 files / 128 tests passed; production build clean (19 precache entries); `npm run test:e2e` 22 tests: 17 passed, 5 intentional project/live skips; `npm run test:e2e:live` 1 passed, 1 project skip; production dependency audit zero vulnerabilities. | Gate 3+ unchecked. Dictionary and translation UI remain Gate 1 placeholders until later gates. Per-language pair capability flags remain `unverified` until the Gate 3 directory validation. Custom LibreTranslate CORS/availability depends on the user-configured endpoint. Four moderate dev-only toolchain advisories remain; production dependencies are clean. | **Approved by user in chat; Gate 3 started** |
| 3 — Dictionary | 2026-12-17 | **PASS.** Implemented the live dictionary route with debounced, abortable, keyboard-operable suggestions; case-preserving lookup; loading, not-found, retryable and no-structured-content states; canonical-title redirect navigation; normalized entry article with part of speech, extracted noun gender, labels, numbered senses, examples, relations, phrases, etymology, pronunciation/audio, fallback plain text, source revision and CC BY-SA attribution; English-source Wiktionary translation tables plus `term/translations` subpage merge by POS/language with confident gloss-to-sense matching and unmatched gloss groups kept separate; target-English dictionary glosses; separately badged MyMemory headword translation for non-English pairs with loading, quota, offline/network, provider and retry states; monolingual view toggle preserving term/pair; browser-speech fallback with unavailable handling; deduplicating local save snapshots (sense/example/phrase) for library and trainer destinations with IndexedDB v3 migration. Typecheck clean; `npm test` 30 files / 182 tests passed; Chrome live checks verified real Wiktionary entries `gehen`, `geht`, `house` with translations, live suggestions, real MyMemory result, zero console errors and zero mobile horizontal overflow; screenshots reviewed for desktop/mobile entries. Review fixes: inflection cell text extraction now converts BR/block boundaries to spaces (`кон kon` instead of `конkon`, Bulgarian fixture + browser test); machine-translation results are links to the flipped lookup pair (live click opened French `allons` entry). `npm run build` succeeds with 19 precache entries; `npm run test:e2e` 34 tests: 29 passed, 5 intentional project/live skips; `npm run test:e2e:live` 1 passed, 1 project skip; axe scans pass on home and dictionary entry; production dependency audit zero vulnerabilities. | Gate 4+ unchecked at that point. English-pair translations depend on available Wiktionary translation tables/subpages; unmatched gloss groups are intentionally not forced onto senses. Machine translation is explicitly labelled and provider quality/quota varies. Bundled JS was 571 kB (175.9 kB gzip) and triggered a chunk-size warning to address during Gate 8 hardening. Per-language pair capability flags remain unverified until the directory gate. Four moderate dev-only toolchain advisories remain; production dependencies are clean. | **Approved by user in chat; Gate 4 started** |
| 4 — Text translation and phrasebook | 2026-12-22 | **PASS.** Implemented `/text/:source-:target` with source/target selection, swap, clear, grapheme-aware character count, auto-detect confirmation before sending, and persisted pair updates; UTF-8 sentence/word chunking capped at 450 bytes with grapheme-safe oversized tokens and exact line-break/whitespace reconstruction; bounded-concurrency jobs with progress, duplicate-submit guard, cancellation that aborts in-flight requests, resume of unfinished chunks, retryable network/timeout/provider failures and no automatic retry for quota/config failures; provider-scoped IndexedDB cache with cached/provider chunk accounting; successful-only translation history with pair/text/result/provider/chunk/character metadata plus tested delete/clear repository operations; result copy, browser speech fallback/stop, provider badge/link, machine-translation notice and labelled non-authoritative local usage estimate; optional browser speech-recognition input hidden when unsupported with inline error handling; locally stored custom LibreTranslate-compatible provider settings (HTTPS validation, key sent only in request body) applied globally; phrasebook with six categories and curated CC0 English/German source packs (30 phrases each), attribution/licence, unsupported-source notices, on-demand current-provider translation with cache reuse, machine-translation labels, copy/speak/save/add-to-trainer dedupe; home/navigation/README honesty updates and route error-boundary reset. Verification: `npm run typecheck` clean; `npm test` 35 files / 215 tests passed; `npm run build` clean with 19 PWA precache entries; `npm run test:e2e` 44 tests: 39 passed and 5 intentional project/live skips, including reviewed desktop/mobile layout screenshots, axe scans on the translation result and phrasebook, custom endpoint flow and cache reuse; `npm run test:e2e:live` 1 passed, 1 project skip; `npm audit --omit=dev` 0 vulnerabilities. | Gate 5+ unchecked. Phrasebook source packs cover English and German only; other source languages show an unsupported notice. Machine-translation quality/quota varies by provider; custom endpoint CORS/availability depends on user configuration. Translation-history delete/clear is implemented and integration-tested at the repository layer; the `/recent` and `/saved` library interfaces remain Gate 6. Bundled JS is 731.71 kB (243.28 kB gzip) and still triggers a Vite chunk-size warning to address during Gate 8 hardening. Four moderate dev-only toolchain advisories remain; production dependencies are clean. | **Approved by user in chat; Gate 5 started** |
| 5 — Conjugation and directory | 2026-12-23 | **PASS.** Implemented `/verb-tables`, `/verb-tables/:language` and `/verb-tables/:language/:verb` with language chooser/search, normalized inflection tables, form-of lemma links to verb tables and dictionary, missing-table explanations that never invent forms, focusable horizontal-scroll table regions, RTL `lang`/`dir` propagation, source revision/CC BY-SA attribution and error/retry states. Implemented `/dictionaries` listing only provider-capability-valid distinct pairs with separate coverage/limits for English-source, English-target and non-English evidence; non-English source groups expand on demand; current-pair, reverse-pair and term-preserving pair links, plus safe pair switching in the shared search form. Added optional Wiktionary `getNearbyTitles` against the matching language edition with caching, filtering and empty/error omission; the entry view hides nearby titles unless titles are returned. Updated language capability flags and home/navigation honesty. Verification: `npm run typecheck` clean; `npm test` 38 files / 233 tests passed; `npm run build` clean with 19 PWA precache entries (bundled JS 749.28 kB / 247.85 kB gzip, still above the 500 kB warning threshold to address in Gate 8); `npm run test:e2e` 54 tests: 49 passed and 5 intentional project/live skips, covering directory coverage/limits, reverse/term links, verb tables, form-of/missing-table states, RTL and mobile wide-table scroller behavior, nearby-title omission/presence and desktop axe scans; `npm run test:e2e:live` 1 passed, 1 project skip; `npm audit --omit=dev` 0 vulnerabilities. | Gate 6+ unchecked. Verb-table coverage depends on the English Wiktionary entry and language section; absent tables are explained rather than fabricated. Nearby titles depend on the matching language-edition `allpages` response and are omitted on empty/error responses. Directory pair links do not guarantee a term exists in another language. Four moderate dev-only toolchain advisories remain; production dependencies are clean. | **Approved by user in chat; Gate 6 started** |
| 6 — Local library | 2026-12-23 | **PASS.** Implemented IndexedDB schema v5 and a local-store abstraction with memory fallback across all local repositories. Optional browser-only profile and preferences persist without sign-in or sync; explicit `Save to Saved words` buttons beside dictionary senses, examples, phrases and phrasebook translations keep snapshots discoverable; `/saved` supports saved senses, examples and phrases with normalized lexical snapshots, fresh lookup links, favorites, collections, tags, notes, filters and confirmed deletes; `/recent` records successful dictionary lookups and text translations, deduplicates repeated refreshes, opens fresh lookups and supports per-entry delete plus confirmed clear. Backup format v2 exports only user-owned records and normalized snapshots (excluding cached responses and custom provider endpoints/API keys), validates strictly before writes, upgrades legacy v1 backups and reports added/replaced/skipped counts under explicit skip or replace conflict modes while leaving existing data intact on invalid input. Clear-history, clear-cache and clear-all are separate confirmed actions with accurate kept/deleted descriptions. When storage is unavailable, the app warns visibly and remains usable in memory until reload. Verification: `npm run typecheck` clean; `npm test` 41 files / 262 tests passed; `npm run build` clean with 19 PWA precache entries (bundled JS 798.49 kB / 258.80 kB gzip, still above the 500 kB warning threshold to address in Gate 8); `npm run test:e2e` 64 tests: 59 passed and 5 intentional project/live skips, including desktop/mobile saved-library, history, backup export/import/conflict, destructive-clear and storage-unavailable flows plus axe accessibility scans on saved and recent pages; `npm run test:e2e:live` 1 passed, 1 project skip; `npm audit --omit=dev` 0 vulnerabilities. | Gate 7+ unchecked. All library data stays in this browser only; there is no account, sync or server-side recovery. Memory-only mode resets on reload as warned. Recovery depends on user-exported JSON backups; malformed or conflicting imports are rejected before writes or reported with explicit skip/replace counts. Four moderate dev-only toolchain advisories remain; production dependencies are clean. | **Approved by user in chat; Gate 7 started** |
