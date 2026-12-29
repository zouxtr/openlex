import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useApiProviders } from '../../app/ProviderContext'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { PairProblem } from '../../components/RouteProblems'
import { SearchForm } from '../../components/SearchForm'
import {
  getLanguage,
  pairToSlug,
  parsePairSlug,
  type LanguagePair,
} from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { recordLookupHistory } from '../../lib/db/lookupHistory'
import { DictionaryEntryArticle } from './DictionaryEntryArticle'
import { describeDictionaryError } from './dictionaryErrors'

export function DictionaryPage() {
  const { pair: pairSlug = '', term } = useParams()
  const pair = parsePairSlug(pairSlug)
  const source = pair ? getLanguage(pair.source) : undefined
  const target = pair ? getLanguage(pair.target) : undefined
  if (!pair || !source || !target) return <PairProblem slug={pairSlug} />
  return (
    <DictionaryLookupRoute
      pair={pair}
      term={term}
      source={source}
      target={target}
    />
  )
}

function DictionaryLookupRoute({
  pair,
  term,
  source,
  target,
}: {
  pair: LanguagePair
  term?: string
  source: NonNullable<ReturnType<typeof getLanguage>>
  target: NonNullable<ReturnType<typeof getLanguage>>
}) {
  const normalizedTerm = (term ?? '').trim()
  const location = useLocation()
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const { lexical } = useApiProviders()
  const monolingual = new URLSearchParams(location.search).get('view') === 'monolingual'

  const query = useQuery({
    queryKey: ['dictionary-entry', lexical.id, pair.source, normalizedTerm],
    queryFn: ({ signal }) => lexical.getEntry(normalizedTerm, pair.source, signal),
    enabled: normalizedTerm.length > 0,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  })

  useDocumentTitle(
    normalizedTerm
      ? `${query.data?.title ?? normalizedTerm} — ${source.name} to ${target.name} dictionary`
      : 'Dictionary',
  )

  const canonicalTitle = query.data?.title
  useEffect(() => {
    if (!canonicalTitle || !normalizedTerm || canonicalTitle === normalizedTerm) {
      return
    }
    navigate(
      `/translate/${pairToSlug(pair)}/${encodeURIComponent(canonicalTitle)}${location.search}${location.hash}`,
      { replace: true },
    )
  }, [
    canonicalTitle,
    normalizedTerm,
    pair.source,
    pair.target,
    location.search,
    location.hash,
    navigate,
  ])

  useEffect(() => {
    if (!query.data) return
    const canonicalTerm = query.data.title.trim()
    if (!canonicalTerm) return
    void recordLookupHistory({
      term: canonicalTerm,
      language: pair.source,
      pair: { source: pair.source, target: pair.target },
    }).catch(() => {
      // History is a convenience feature; a storage failure must not break the entry.
    })
  }, [pair.source, pair.target, query.data])

  if (!normalizedTerm) {
    return (
      <article className="wiki-page dictionary-landing">
        <PageTabs active="dictionary" />
        <h1 className="page-title">Dictionary</h1>
        <Notice tone="info" title="Wiktionary-backed dictionary">
          Look up a word in <strong>{source.name}</strong>. For English pairs, dictionary
          translations come from Wiktionary gloss tables. Pairs without English show source
          definitions and a separately badged machine translation of the headword. Content is
          adapted from Wiktionary under CC BY-SA 4.0.
        </Notice>
        <section className="dictionary-landing__search" aria-labelledby="landing-search-heading">
          <h2 id="landing-search-heading">Look up a word in {source.name}</h2>
          <SearchForm variant="home" />
        </section>
        <p className="dictionary-landing__pair-note">
          Current pair: <strong>{source.name}</strong> → <strong>{target.name}</strong>. Changing
          the languages updates this page's address without losing your place.
        </p>
        <p className="back-link">
          <Link to="/">Return to main page</Link>
        </p>
      </article>
    )
  }

  if (query.isPending || query.isFetching) {
    return (
      <article className="wiki-page dictionary-entry">
        <PageTabs active="dictionary" />
        <h1
          className="page-title entry-title"
          lang={source.code}
          dir={source.direction}
        >
          {normalizedTerm}
        </h1>
        <p className="lookup-status" role="status" aria-live="polite">
          Looking up the {source.name} entry in Wiktionary…
        </p>
      </article>
    )
  }

  if (query.isError || !query.data) {
    const copy = describeDictionaryError(query.error, source.name, normalizedTerm, !online)
    const wiktionarySearchUrl = `https://en.wiktionary.org/w/index.php?search=${encodeURIComponent(
      normalizedTerm,
    )}`
    return (
      <article className="wiki-page dictionary-entry">
        <PageTabs active="dictionary" />
        <h1
          className="page-title entry-title"
          lang={source.code}
          dir={source.direction}
        >
          {normalizedTerm}
        </h1>
        <Notice
          tone={copy.canRetry ? 'error' : 'warning'}
          title={copy.title}
          role={copy.canRetry ? 'alert' : undefined}
        >
          <p>{copy.message}</p>
        </Notice>
        <div className="button-row">
          {copy.canRetry ? (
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
            href={wiktionarySearchUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Search Wiktionary
          </a>
          <Link className="wiki-button wiki-button--quiet" to="/">
            Return to search
          </Link>
        </div>
      </article>
    )
  }

  return (
    <DictionaryEntryArticle
      entry={query.data}
      pair={pair}
      source={source}
      target={target}
      monolingual={monolingual}
    />
  )
}
