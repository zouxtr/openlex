import { Link } from 'react-router-dom'
import { Notice } from '../../components/Notice'
import { PHRASEBOOK_CATEGORIES, PHRASEBOOK_PACKS, PHRASEBOOK_PHRASES } from '../../data/phrasebook'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

const RUNTIME_DEPENDENCIES = [
  ['React and React DOM', 'MIT'],
  ['React Router', 'MIT'],
  ['TanStack Query', 'MIT'],
  ['Zod', 'MIT'],
  ['DOMPurify', 'MPL-2.0 or Apache-2.0'],
  ['franc-min', 'MIT'],
  ['idb', 'ISC'],
] as const

export function SourcesPage() {
  useDocumentTitle('Sources and licences')

  return (
    <article className="wiki-page release-page sources-page">
      <header className="page-header">
        <p className="release-page__kicker">Upstream data, attribution and limits</p>
        <h1 className="page-title">Sources and licences</h1>
        <p className="page-lede">
          OpenLex combines public dictionary data, machine-translation providers and original
          phrasebook material. This page names each source, its licence or terms and the limits
          users should expect.
        </p>
      </header>

      <Notice tone="info" title="No PONS or Wikimedia branding">
        OpenLex uses no PONS content or marks and no Wikimedia logos or trademarks. Wiktionary text
        is attributed in each entry; naming Wiktionary as a source does not imply endorsement.
      </Notice>

      <section className="release-section" aria-labelledby="sources-wiktionary-heading">
        <h2 id="sources-wiktionary-heading">Wiktionary — dictionary evidence</h2>
        <p>
          Dictionary entries, search suggestions, inflection tables and nearby titles are requested
          directly from Wiktionary MediaWiki APIs, such as{' '}
          <a
            href="https://en.wiktionary.org/w/api.php"
            target="_blank"
            rel="noopener noreferrer"
          >
            en.wiktionary.org/w/api.php
          </a>{' '}
          and matching language-edition suggestions APIs. Content is adapted and displayed with a
          link to the source page and revision where provided.
        </p>
        <ul>
          <li>
            <strong>Licence:</strong> Wiktionary text is available under{' '}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Creative Commons Attribution-ShareAlike 4.0
            </a>
            . Adapted content remains subject to that licence and attribution.
          </li>
          <li>
            <strong>Requests:</strong> suggestions are debounced and cancellable, requests are
            bounded by a small concurrency limit with a timeout and at most one retry, and
            successful responses are cached locally by release and language.
          </li>
          <li>
            <strong>Limits:</strong> coverage depends on the community-edited entries available for
            each language. Translation tables and inflection tables are shown only when the source
            supplies them; senses or other missing data are never invented.
          </li>
        </ul>
      </section>

      <section className="release-section" aria-labelledby="sources-translation-heading">
        <h2 id="sources-translation-heading">Machine translation providers</h2>
        <div
          className="release-table-wrap"
          role="region"
          aria-label="Translation providers, terms and limits"
          tabIndex={0}
        >
          <table className="release-table">
            <caption className="visually-hidden">
              Translation providers, terms and limits
            </caption>
            <thead>
              <tr>
                <th scope="col">Provider</th>
                <th scope="col">When used</th>
                <th scope="col">Terms and limits</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <a
                    href="https://mymemory.translated.net/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    MyMemory
                  </a>
                </td>
                <td>Default text translation, phrasebook translations and non-English headword glosses.</td>
                <td>
                  Free machine-translation API with per-IP character limits (5,000 characters/day
                  anonymously, higher with a contact email arranged outside OpenLex). Requests are
                  capped at 500 bytes; OpenLex splits text at 450 UTF-8 bytes. Local usage estimates
                  are approximate, not authoritative.
                </td>
              </tr>
              <tr>
                <td>Custom LibreTranslate-compatible endpoint</td>
                <td>Only when you configure and save an HTTPS endpoint in Settings.</td>
                <td>
                  Its operator&apos;s terms, availability, CORS policy, quotas and privacy practices
                  apply. The endpoint URL and optional API key are stored only in this browser; the
                  key is sent only in the request body to that endpoint, never in a URL. OpenLex does
                  not bundle an API key or proxy requests.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Machine output is labelled separately from dictionary evidence and is not editorial or
          native-speaker verified. Translation results are cached locally with a 30-day expiry and
          can be removed from Settings or the Saved words data controls.
        </p>
      </section>

      <section className="release-section" aria-labelledby="sources-phrasebook-heading">
        <h2 id="sources-phrasebook-heading">Phrasebook source packs</h2>
        <p>
          OpenLex&apos;s phrasebook source phrases are part of the OpenLex project and are licensed
          under the{' '}
          <a
            href="https://www.gnu.org/licenses/agpl-3.0.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            GNU Affero General Public License v3.0 or later
          </a>
          . Current packs: {PHRASEBOOK_PACKS.map((pack) => pack.title).join(', ')}, covering{' '}
          {PHRASEBOOK_CATEGORIES.length} categories and {PHRASEBOOK_PHRASES.length} source phrases
          in total. They have not been verified by native speakers. Target phrases are generated on
          demand by the current machine-translation provider and are not PONS content.
        </p>
      </section>

      <section className="release-section" aria-labelledby="sources-application-heading">
        <h2 id="sources-application-heading">OpenLex application licence</h2>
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
          . A copy of the licence is included in the project&apos;s LICENSE file.
        </p>
        <p>
          AGPL-3.0 is a strong copyleft licence: if you distribute the app or make a modified version
          available to users over a network, you must offer the corresponding source code under the
          same licence. This prevents modified proprietary closed-source versions from being
          distributed. It is not a non-commercial licence; commercial use is allowed when the AGPL
          terms, including source sharing, are met.
        </p>
        <p>
          Third-party dependencies and upstream Wiktionary content are not relicensed by OpenLex and
          remain under their own licences listed above and below.
        </p>
      </section>

      <section className="release-section" aria-labelledby="sources-dependencies-heading">
        <h2 id="sources-dependencies-heading">Application dependencies</h2>
        <p>
          The client bundle uses the following runtime libraries under their respective open-source
          licences. Their licence texts are distributed with the packages in the project source
          tree; no external font, analytics or tracker package is included.
        </p>
        <div
          className="release-table-wrap"
          role="region"
          aria-label="Runtime dependency licences"
          tabIndex={0}
        >
          <table className="release-table">
            <caption className="visually-hidden">Runtime dependency licences</caption>
            <thead>
              <tr>
                <th scope="col">Library</th>
                <th scope="col">Licence</th>
              </tr>
            </thead>
            <tbody>
              {RUNTIME_DEPENDENCIES.map(([name, licence]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{licence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="release-section" aria-labelledby="sources-local-heading">
        <h2 id="sources-local-heading">What OpenLex does not include</h2>
        <ul>
          <li>No PONS editorial dictionary content, audio, images, branding or trademarks.</li>
          <li>No bundled dictionary corpus: lexical data is requested from Wiktionary at runtime and cached in your browser.</li>
          <li>No OpenLex server runtime, serverless function, proxy or shared private API key.</li>
          <li>No accounts, subscriptions, shop, advertising, analytics, trackers or cross-device sync.</li>
        </ul>
      </section>

      <p className="back-link">
        <Link to="/about">About OpenLex</Link>
        <span aria-hidden="true"> · </span>
        <Link to="/">Return to main page</Link>
      </p>
    </article>
  )
}
