import { Link } from 'react-router-dom'
import { Notice } from '../../components/Notice'
import { LANGUAGES } from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function AboutPage() {
  useDocumentTitle('About OpenLex')

  return (
    <article className="wiki-page release-page about-page">
      <header className="page-header">
        <p className="release-page__kicker">Independent client-side language reference</p>
        <h1 className="page-title">About OpenLex</h1>
        <p className="page-lede">
          OpenLex is a browser-based dictionary, translation and vocabulary-learning application
          built from public data sources and local browser storage. It runs as a static site: there
          is no OpenLex application server, account system or database.
        </p>
      </header>

      <Notice tone="info" title="Not affiliated with PONS or Wikimedia">
        OpenLex is an independent project. It is not affiliated with, endorsed by or sponsored by
        PONS, Wikimedia Foundation, Wikipedia or Wiktionary. OpenLex does not include PONS editorial
        content, PONS audio or PONS/Wikimedia logos and trademarks.
      </Notice>

      <section className="release-section" aria-labelledby="about-scope-heading">
        <h2 id="about-scope-heading">What OpenLex provides</h2>
        <ul>
          <li>
            <strong>Dictionary lookup:</strong> suggestions and entries adapted from Wiktionary for
            the {LANGUAGES.length} registered languages, including senses, examples, relations,
            pronunciation/audio when upstream data provides them and source-revision links.
          </li>
          <li>
            <strong>Verb tables and dictionary directory:</strong> conjugation/declension tables
            only when the dictionary entry supplies them, plus a directory of pairs the configured
            providers can attempt and their coverage limits.
          </li>
          <li>
            <strong>Text translation:</strong> sentence-aware, chunked machine translation through
            MyMemory by default or a LibreTranslate-compatible endpoint that you configure locally.
          </li>
          <li>
            <strong>Phrasebook:</strong> curated English and German source phrase packs licensed
            under AGPL-3.0-or-later, with on-demand machine translation and a shared local cache.
          </li>
          <li>
            <strong>Local library and trainer:</strong> saved words, collections, favorites, notes,
            lookup and translation history, spaced-repetition decks/cards/reviews, and versioned
            JSON backup export/import.
          </li>
          <li>
            <strong>Settings and offline shell:</strong> appearance, default language pair, daily
            goal, provider configuration, local data controls and a service worker that keeps the
            interface available offline.
          </li>
        </ul>
      </section>

      <section className="release-section" aria-labelledby="about-data-heading">
        <h2 id="about-data-heading">Data sources and attribution</h2>
        <p>
          Dictionary evidence comes from Wiktionary through its public MediaWiki API. Entry views
          link to the source revision and display CC BY-SA 4.0 attribution. Machine translation is
          clearly labelled: MyMemory is the default provider, and a custom LibreTranslate-compatible
          endpoint is used only when you save one in Settings. Phrasebook source packs are original
          OpenLex material licensed under AGPL-3.0-or-later, while generated target phrases are
          machine translations.
        </p>
        <p>
          <Link to="/sources">Read the full source, licence and quota notes</Link>.
        </p>
      </section>

      <section className="release-section" aria-labelledby="about-license-heading">
        <h2 id="about-license-heading">Application licence</h2>
        <p>
          OpenLex&apos;s original source code and original phrasebook source packs are licensed under
          the{' '}
          <a
            href="https://www.gnu.org/licenses/agpl-3.0.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)
          </a>
          . This strong copyleft licence requires anyone who distributes the app or makes a modified
          version available over a network to offer the corresponding source code under the same
          licence. It is not a non-commercial licence: commercial use is allowed only when the AGPL
          terms, including source sharing, are met.
        </p>
        <p>
          Third-party dependencies and upstream Wiktionary content are not relicensed by OpenLex and
          remain under their own licences, listed on the sources page.
        </p>
      </section>

      <section className="release-section" aria-labelledby="about-privacy-heading">
        <h2 id="about-privacy-heading">Privacy and local-only storage</h2>
        <p>
          OpenLex has no backend, proxy, analytics, advertising or tracking scripts, and it does not
          load external web fonts. Preferences, saved items, collections, history, trainer records,
          cached API responses and optional custom provider settings stay in this browser profile
          through IndexedDB and browser caches. There is no sign-in, cross-device sync or
          server-side recovery.
        </p>
        <p>
          Live requests go directly from your browser to the upstream services you use: Wiktionary
          for dictionary data, MyMemory for default translation, and the custom endpoint you
          configure if any. Those services receive the request text and your IP address under their
          own policies. The static host serving the app files sees ordinary HTTP request logs for
          those files. A custom provider key stays in this browser and is sent only in request
          bodies to that endpoint, never in a URL or an OpenLex backup.
        </p>
        <p>
          Clearing this browser&apos;s site data removes everything OpenLex stored locally, so export
          a JSON backup from Settings or Saved words first if you want to keep it.
        </p>
      </section>

      <section className="release-section" aria-labelledby="about-limits-heading">
        <h2 id="about-limits-heading">Known limitations</h2>
        <ul>
          <li>
            Wiktionary coverage, translation tables and inflection tables vary by language and entry;
            missing data is explained rather than invented.
          </li>
          <li>
            Machine translation quality varies, is not editorial or native-speaker verified, and
            may be limited by provider quotas. MyMemory free usage is limited per IP address;
            OpenLex chunks text into requests of at most 450 UTF-8 bytes to stay under its 500-byte
            request limit.
          </li>
          <li>
            The phrasebook source packs currently cover English and German only. Other source
            languages show an honest unsupported notice.
          </li>
          <li>
            Browser speech playback and voice input depend on browser/device support. Custom
            translation endpoints also depend on their own availability, quotas and CORS policy.
          </li>
          <li>
            Live lookups and uncached translations need a network connection. Offline mode keeps the
            app shell and previously cached entries or translations readable, and service-worker
            updates wait for you to choose Reload to update.
          </li>
        </ul>
      </section>

      <p className="back-link">
        <Link to="/">Return to main page</Link>
      </p>
    </article>
  )
}
