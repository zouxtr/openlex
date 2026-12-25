import { Link } from 'react-router-dom'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { SearchForm } from '../../components/SearchForm'
import { LANGUAGES } from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

const STATUS_ROWS = [
  ['Interface and language selection', 'Ready'],
  ['Local appearance preferences', 'Ready'],
  ['Dictionary lookup', 'Ready'],
  ['Text translation', 'Ready'],
  ['Phrasebook', 'Ready'],
  ['Conjugation', 'Ready'],
  ['Saved library and history', 'Ready'],
  ['Vocabulary trainer', 'Ready'],
] as const

export function HomePage() {
  useDocumentTitle('Main page')

  return (
    <article className="wiki-page home-page">
      <PageTabs active="home" />
      <header className="home-hero">
        <p className="home-kicker">Independent open-data language reference</p>
        <h1 className="page-title">Welcome to OpenLex</h1>
        <p className="home-lede">
          A multilingual dictionary and language-learning companion that runs entirely in your
          browser. No account, no server, and no tracking.
        </p>
      </header>

      <Notice tone="info" title="Dictionary, verb tables, text translation and phrasebook available">
        Dictionary lookup and verb tables are connected to Wiktionary, and the dictionary
        directory lists provider-backed language pairs with their coverage limits. The text
        translator and the English/German phrasebook source packs use MyMemory by default, with an
        optional LibreTranslate-compatible endpoint configured locally. Saved words, collections,
        lookup history, versioned local backup/restore and a local vocabulary trainer with
        spaced-repetition review are available. OpenLex is not affiliated with PONS or Wikipedia.
      </Notice>

      <section className="home-search" aria-labelledby="home-search-heading">
        <h2 id="home-search-heading" className="home-search__heading">
          Look up a word
        </h2>
        <SearchForm variant="home" />
        <p className="home-search__hint">
          {LANGUAGES.length} languages are registered. Submitting a word opens its dictionary
          entry. English pairs use Wiktionary dictionary evidence; pairs without English show
          source definitions plus a clearly labelled machine translation of the headword.
        </p>
      </section>

      <div className="home-layout">
        <section className="wiki-section" aria-labelledby="about-project-heading">
          <h2 id="about-project-heading">About the project</h2>
          <p>
            OpenLex is a client-side reading and language-learning application. Its dictionary and
            translation layer is being built against public, attributable sources rather than a
            private PONS corpus. Where a source provides dictionary evidence, that evidence will be
            shown separately from clearly labelled machine translation.
          </p>
          <p>
            History, saved words, appearance settings and vocabulary training decks, cards and
            review history stay in this browser through local storage. Nothing is sent to an
            OpenLex server because there is no OpenLex server.
          </p>
          <h3>What works now</h3>
          <p>
            Dictionary lookup is live for the registered languages, with debounced suggestions,
            normalized senses, examples, pronunciation controls, relations, inflection tables,
            translation panels and local save actions. The verb tables route searches entries
            that provide conjugation or declension tables, and the dictionary directory lists
            only pairs the configured providers can attempt. The text translator provides
            chunked, cancellable machine translation with optional browser voice input, and the
            phrasebook generates cached machine translations from curated CC0 English and German
            source packs. The vocabulary trainer turns saved senses, examples and phrases into
            local decks reviewed with flashcard, multiple-choice, typed-answer and available-audio
            modes. Sections marked <span className="inline-status">planned</span> explain their
            status honestly rather than presenting unfinished features as available.
          </p>
        </section>

        <aside className="wiki-aside" aria-labelledby="project-status-heading">
          <h2 id="project-status-heading">Project status</h2>
          <table className="status-table">
            <caption className="visually-hidden">Current OpenLex feature status</caption>
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {STATUS_ROWS.map(([area, status]) => (
                <tr key={area}>
                  <td>{area}</td>
                  <td>
                    <span
                      className={
                        status === 'Ready'
                          ? 'status-label status-label--ready'
                          : 'status-label status-label--planned'
                      }
                    >
                      {status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="wiki-aside__links">
            <Link to="/about">About OpenLex</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/sources">Sources and licences</Link>
          </p>
        </aside>
      </div>

      <section className="wiki-section" aria-labelledby="principles-heading">
        <h2 id="principles-heading">Built to stay in your browser</h2>
        <div className="principles">
          <section aria-labelledby="principle-sources">
            <h3 id="principle-sources">Public sources</h3>
            <p>
              The planned data layer uses browser-callable public interfaces, credits its upstream
              sources, and keeps the provider's limits visible. No PONS text or marks are used.
            </p>
          </section>
          <section aria-labelledby="principle-local">
            <h3 id="principle-local">Local by default</h3>
            <p>
              Personal preferences and future study data belong to this browser profile. There is no
              sign-in, remote profile, advertising identifier or analytics script.
            </p>
          </section>
          <section aria-labelledby="principle-honest">
            <h3 id="principle-honest">Clear about quality</h3>
            <p>
              Dictionary evidence and machine translation will carry different labels. Missing data
              will produce an explanation and a source link, never invented content.
            </p>
          </section>
        </div>
      </section>
    </article>
  )
}
