import { useEffect, useId, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { useApiProviders } from '../../app/ProviderContext'
import { InflectionTables } from '../../components/InflectionTables'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { LanguageProblem } from '../../components/RouteProblems'
import { SourceAttribution } from '../../components/SourceAttribution'
import {
  LANGUAGES,
  getLanguage,
  getLanguageBySlug,
  isLanguageCode,
  pairToSlug,
  withSourceLanguage,
  type Language,
} from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { lookupPath } from '../dictionary/lookupPaths'
import { describeDictionaryError } from '../dictionary/dictionaryErrors'

function VerbSearchForm({
  language,
  initialTerm,
  onLanguageChange,
  onSubmit,
}: {
  language: Language
  initialTerm: string
  onLanguageChange: (code: Language['code']) => void
  onSubmit: (term: string) => void
}) {
  const generatedId = useId()
  const selectId = `${generatedId}-language`
  const inputId = `${generatedId}-term`
  const [term, setTerm] = useState(initialTerm)

  useEffect(() => {
    setTerm(initialTerm)
  }, [initialTerm])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = term.trim()
    if (!trimmed) return
    onSubmit(trimmed)
  }

  return (
    <form
      className="verb-search"
      role="search"
      aria-label="Verb table lookup"
      onSubmit={handleSubmit}
    >
      <div className="verb-search__fields">
        <div className="lexical-field">
          <label htmlFor={selectId}>Verb language</label>
          <select
            id={selectId}
            className="lexical-select"
            value={language.code}
            onChange={(event) => {
              if (isLanguageCode(event.target.value)) onLanguageChange(event.target.value)
            }}
          >
            {LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="lexical-field lexical-field--grow">
          <label htmlFor={inputId}>Verb or inflected form</label>
          <input
            id={inputId}
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={`Look up a verb in ${language.name}`}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </div>
        <button type="submit" className="wiki-button verb-search__submit">
          Open verb tables
        </button>
      </div>
      <p className="verb-search__hint">
        Search a lemma or an inflected form in {language.name}. Tables are shown only when the
        corresponding English Wiktionary entry provides them.
      </p>
    </form>
  )
}

export function VerbTablesPage() {
  const { language: languageSlug, verb: rawVerb } = useParams()
  const routeLanguage = languageSlug ? getLanguageBySlug(languageSlug) : undefined
  if (languageSlug && !routeLanguage) return <LanguageProblem slug={languageSlug} />
  return (
    <VerbTablesWorkspace routeLanguage={routeLanguage} rawVerb={rawVerb} />
  )
}

function VerbTablesWorkspace({
  routeLanguage,
  rawVerb,
}: {
  routeLanguage?: Language
  rawVerb?: string
}) {
  const navigate = useNavigate()
  const { preferences } = usePreferences()
  const { lexical } = useApiProviders()
  const [landingLanguageCode, setLandingLanguageCode] = useState(
    preferences.pair.source,
  )
  const activeLanguage =
    routeLanguage ??
    getLanguage(landingLanguageCode) ??
    getLanguage('en') ??
    LANGUAGES[0]!
  const normalizedVerb = (rawVerb ?? '').trim()
  const dictionaryPair = withSourceLanguage(preferences.pair, activeLanguage.code)

  useDocumentTitle(
    normalizedVerb
      ? `${normalizedVerb} — ${activeLanguage.name} verb tables`
      : routeLanguage
        ? `Verb tables — ${activeLanguage.name}`
        : 'Verb tables',
  )

  const query = useQuery({
    queryKey: ['verb-entry', lexical.id, activeLanguage.code, normalizedVerb],
    queryFn: ({ signal }) =>
      lexical.getEntry(normalizedVerb, activeLanguage.code, signal),
    enabled: Boolean(routeLanguage && normalizedVerb),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  })

  const handleLanguageChange = (code: Language['code']) => {
    if (!routeLanguage) {
      setLandingLanguageCode(code)
      return
    }
    const nextLanguage = getLanguage(code)
    if (!nextLanguage) return
    navigate(
      `/verb-tables/${nextLanguage.slug}${
        normalizedVerb ? `/${encodeURIComponent(normalizedVerb)}` : ''
      }`,
    )
  }

  const handleSearch = (term: string) => {
    navigate(`/verb-tables/${activeLanguage.slug}/${encodeURIComponent(term)}`)
  }

  const entry = routeLanguage && normalizedVerb ? query.data : undefined
  const failure =
    routeLanguage && normalizedVerb && query.isError
      ? describeDictionaryError(query.error, activeLanguage.name, normalizedVerb)
      : null

  return (
    <article className="wiki-page verb-tables-page">
      <PageTabs />
      <header className="page-header">
        <h1 className="page-title">Verb tables</h1>
        <p className="page-lede">
          Search conjugations and declensions extracted from Wiktionary entries. Tables are
          normalized into keyboard-scrollable rows and columns; missing tables are explained
          rather than filled in, and every table retains its source attribution.
        </p>
      </header>

      <VerbSearchForm
        language={activeLanguage}
        initialTerm={normalizedVerb}
        onLanguageChange={handleLanguageChange}
        onSubmit={handleSearch}
      />

      {!routeLanguage ? (
        <section aria-labelledby="verb-languages-heading">
          <h2 id="verb-languages-heading">Choose a language</h2>
          <p className="muted-note">
            Inflection table coverage varies by language and word. Select a language to search
            its Wiktionary-backed entries.
          </p>
          <ul className="language-link-grid">
            {LANGUAGES.map((language) => (
              <li key={language.code}>
                <Link
                  to={`/verb-tables/${language.slug}`}
                  lang={language.code}
                  dir={language.direction}
                >
                  {language.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : !normalizedVerb ? (
        <section aria-labelledby="verb-language-guide-heading">
          <h2 id="verb-language-guide-heading">{activeLanguage.name} verb tables</h2>
          <Notice tone="info" title="Search a lemma or inflected form">
            Enter a {activeLanguage.name} verb or form above. For example, a form-of entry links
            back to its lemma, and an entry without an extracted table links to the original
            Wiktionary source instead of inventing forms.
          </Notice>
          <p className="back-link">
            <Link to={`/translate/${pairToSlug(dictionaryPair)}`}>
              Open the {activeLanguage.name} dictionary
            </Link>
            {' · '}
            <Link to="/dictionaries">Browse dictionary pairs</Link>
          </p>
        </section>
      ) : query.isPending || query.isFetching ? (
        <section className="verb-entry" aria-labelledby="verb-entry-heading">
          <h2
            id="verb-entry-heading"
            className="verb-entry__title"
            lang={activeLanguage.code}
            dir={activeLanguage.direction}
          >
            {normalizedVerb}
          </h2>
          <p className="lookup-status" role="status" aria-live="polite">
            Looking up {normalizedVerb} in {activeLanguage.name} Wiktionary…
          </p>
        </section>
      ) : failure || !entry ? (
        <section className="verb-entry" aria-labelledby="verb-entry-heading">
          <h2
            id="verb-entry-heading"
            className="verb-entry__title"
            lang={activeLanguage.code}
            dir={activeLanguage.direction}
          >
            {normalizedVerb}
          </h2>
          <Notice
            tone={failure?.canRetry ? 'error' : 'warning'}
            title={failure?.title ?? 'Could not load verb tables'}
            role={failure?.canRetry ? 'alert' : undefined}
          >
            <p>
              {failure?.message ??
                'The dictionary service did not return a usable entry for these verb tables.'}
            </p>
          </Notice>
          <div className="button-row">
            {failure?.canRetry ? (
              <button
                type="button"
                className="wiki-button"
                onClick={() => void query.refetch()}
              >
                Try again
              </button>
            ) : null}
            <a
              className="wiki-button wiki-button--quiet"
              href={`https://en.wiktionary.org/w/index.php?search=${encodeURIComponent(
                normalizedVerb,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Search Wiktionary
            </a>
            <Link className="wiki-button wiki-button--quiet" to="/dictionaries">
              Browse dictionary pairs
            </Link>
          </div>
        </section>
      ) : (
        <section className="verb-entry" aria-labelledby="verb-entry-heading">
          <div className="verb-entry__header">
            <div className="verb-entry__title-row">
              <h2
                id="verb-entry-heading"
                className="verb-entry__title"
                lang={activeLanguage.code}
                dir={activeLanguage.direction}
              >
                {entry.title}
              </h2>
              <span className="entry-language-tag">
                {activeLanguage.name} · Wiktionary entry
              </span>
            </div>
            <p className="verb-entry__links">
              <Link to={lookupPath(dictionaryPair, entry.title)}>
                Open {entry.title} in the dictionary
              </Link>
              {' · '}
              <a href={entry.source.url} target="_blank" rel="noopener noreferrer">
                View source entry
              </a>
            </p>
          </div>

          {entry.formOf ? (
            <Notice tone="info" title="Form of a verb or word">
              This entry is a form of{' '}
              <Link
                to={`/verb-tables/${activeLanguage.slug}/${encodeURIComponent(
                  entry.formOf.lemma,
                )}`}
                lang={activeLanguage.code}
                dir={activeLanguage.direction}
              >
                {entry.formOf.lemma}
              </Link>
              {entry.formOf.forms.length > 0 ? (
                <> — {entry.formOf.forms.join('; ')}</>
              ) : null}
              .{' '}
              <Link to={lookupPath(dictionaryPair, entry.formOf.lemma)}>
                Open the lemma in the dictionary
              </Link>
              .
            </Notice>
          ) : null}

          {entry.inflections.length > 0 ? (
            <>
              <p className="verb-entry__note">
                {entry.inflections.length === 1
                  ? 'One inflection table was extracted from the source entry.'
                  : `${entry.inflections.length} inflection table sections were extracted from the source entry.`}{' '}
                Wide tables scroll horizontally inside their focusable region.
              </p>
              <InflectionTables entry={entry} source={activeLanguage} headingLevel={3} />
            </>
          ) : (
            <Notice
              tone="warning"
              title={`No inflection tables found for “${entry.title}”`}
            >
              The {activeLanguage.name} Wiktionary entry for “{entry.title}” does not include a
              parsed conjugation or declension table. No forms are invented here; consult the{' '}
              <a href={entry.source.url} target="_blank" rel="noopener noreferrer">
                original Wiktionary source entry
              </a>{' '}
              or try the lemma if this is an inflected form.
            </Notice>
          )}

          <SourceAttribution entry={entry} />
        </section>
      )}
    </article>
  )
}
