import { memo, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import {
  describeLanguagePairCoverage,
  listSupportedLanguagePairs,
} from '../../data/directory'
import {
  getLanguage,
  pairLabel,
  pairToSlug,
  type Language,
  type LanguageCode,
  type LanguagePair,
} from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { lookupPath, reversePair } from '../dictionary/lookupPaths'

function pairHref(pair: LanguagePair, term: string): string {
  return term ? lookupPath(pair, term) : `/translate/${pairToSlug(pair)}`
}

function LanguageName({ language }: { language: Language }) {
  return (
    <span lang={language.code} dir={language.direction}>
      {language.name}
    </span>
  )
}

function PairName({ pair }: { pair: LanguagePair }) {
  const source = getLanguage(pair.source)
  const target = getLanguage(pair.target)
  if (!source || !target) return null
  return (
    <>
      <LanguageName language={source} />
      <span> → </span>
      <LanguageName language={target} />
    </>
  )
}

function PairGroup({
  source,
  pairs,
  term,
}: {
  source: Language
  pairs: readonly LanguagePair[]
  term: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <details
      className="pair-group"
      data-source-language={source.code}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <LanguageName language={source} />
        <span className="pair-group__count"> — {pairs.length} target pairs</span>
      </summary>
      {open ? <PairDirectoryList pairs={pairs} term={term} /> : null}
    </details>
  )
}

const PairDirectoryList = memo(function PairDirectoryList({
  pairs,
  term,
}: {
  pairs: readonly LanguagePair[]
  term: string
}) {
  return (
    <ul className="pair-directory__grid">
      {pairs.map((pair) => (
        <li key={pairToSlug(pair)}>
          <Link
            to={pairHref(pair, term)}
            className="pair-directory__link"
            aria-label={`${pairLabel(pair)}${term ? `: ${term}` : ''}`}
          >
            <PairName pair={pair} />
          </Link>
        </li>
      ))}
    </ul>
  )
})

function DirectoryTermForm({
  term,
  onTermChange,
}: {
  term: string
  onTermChange: (next: URLSearchParams) => void
}) {
  const { search } = useLocation()
  const [termInput, setTermInput] = useState(term)
  const termInputBaseId = useId()
  const termInputId = `${termInputBaseId}-directory-term`

  useEffect(() => {
    setTermInput(term)
  }, [term])

  const submitTerm = (nextInput: string) => {
    const next = new URLSearchParams(search)
    const trimmed = nextInput.trim()
    if (trimmed) next.set('term', trimmed)
    else next.delete('term')
    onTermChange(next)
  }

  return (
    <>
      <form
        className="directory-term"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          submitTerm(termInput)
        }}
      >
        <div className="lexical-field lexical-field--grow">
          <label htmlFor={termInputId}>Term to preserve in pair links</label>
          <input
            id={termInputId}
            type="search"
            value={termInput}
            onChange={(event) => setTermInput(event.target.value)}
            placeholder="e.g. Haus or house"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <button type="submit" className="wiki-button">
          Update pair links
        </button>
        {term ? (
          <button
            type="button"
            className="wiki-button wiki-button--quiet"
            onClick={() => {
              setTermInput('')
              submitTerm('')
            }}
          >
            Clear term
          </button>
        ) : null}
      </form>
      {term ? (
        <p className="directory-term__active" role="status">
          Pair links currently preserve the term “{term}”.
        </p>
      ) : null}
    </>
  )
}

function CoverageBlock({
  coverage,
  limits,
}: {
  coverage: string
  limits: string
}) {
  return (
    <dl className="pair-coverage">
      <div>
        <dt>Coverage</dt>
        <dd>{coverage}</dd>
      </div>
      <div>
        <dt>Limits</dt>
        <dd>{limits}</dd>
      </div>
    </dl>
  )
}

export function DictionariesPage() {
  useDocumentTitle('Browse dictionaries')
  const { preferences } = usePreferences()
  const [searchParams, setSearchParams] = useSearchParams()
  const term = (searchParams.get('term') ?? '').trim()
  const supportedPairs = useMemo(() => listSupportedLanguagePairs(), [])
  const englishSourcePairs = useMemo(
    () => supportedPairs.filter((pair) => pair.source === 'en'),
    [supportedPairs],
  )
  const englishTargetPairs = useMemo(
    () => supportedPairs.filter((pair) => pair.target === 'en'),
    [supportedPairs],
  )
  const otherPairs = useMemo(
    () =>
      supportedPairs.filter(
        (pair) => pair.source !== 'en' && pair.target !== 'en',
      ),
    [supportedPairs],
  )
  const otherPairGroups = useMemo(() => {
    const groups = new Map<LanguageCode, LanguagePair[]>()
    for (const pair of otherPairs) {
      const existing = groups.get(pair.source)
      if (existing) existing.push(pair)
      else groups.set(pair.source, [pair])
    }
    return Array.from(groups, ([sourceCode, pairs]) => ({
      sourceCode,
      pairs,
    }))
  }, [otherPairs])

  const currentPair = preferences.pair
  const currentSource = getLanguage(currentPair.source)
  const currentTarget = getLanguage(currentPair.target)
  const currentCoverage = describeLanguagePairCoverage(currentPair)
  const reversedPair = reversePair(currentPair)
  const englishSourceCoverage = describeLanguagePairCoverage({
    source: 'en',
    target: currentPair.source === 'en' ? 'de' : currentPair.source,
  })
  const englishTargetCoverage = describeLanguagePairCoverage({
    source: currentPair.source === 'en' ? 'de' : currentPair.source,
    target: 'en',
  })
  const otherCoverage = describeLanguagePairCoverage({
    source: 'de',
    target: 'fr',
  })

  return (
    <article className="wiki-page directory-page">
      <PageTabs />
      <header className="page-header">
        <h1 className="page-title">Browse dictionaries</h1>
        <p className="page-lede">
          Only language pairs that the registered providers can attempt are listed here. Coverage
          and limits are stated for each evidence type; the English-pair entries use Wiktionary
          dictionary evidence, while other pairs show source definitions with a separately badged
          machine translation.
        </p>
      </header>

      <Notice tone="info" title="Provider-backed pairs only">
        <p>
          {supportedPairs.length} pairs are available across{' '}
          {new Set(supportedPairs.flatMap((pair) => [pair.source, pair.target])).size} registered
          languages. Same-language and unknown pairs are never listed. A term may be absent in the
          source entry for another pair; in that case the lookup reports the missing entry rather
          than inventing a translation.
        </p>
      </Notice>

      <section aria-labelledby="current-pair-heading">
        <h2 id="current-pair-heading">Current pair</h2>
        <dl className="request-summary">
          <div>
            <dt>Language pair</dt>
            <dd>
              {currentSource && currentTarget ? (
                <>
                  <LanguageName language={currentSource} />
                  {' → '}
                  <LanguageName language={currentTarget} />
                </>
              ) : (
                pairLabel(currentPair)
              )}
            </dd>
          </div>
          <div>
            <dt>Coverage</dt>
            <dd>{currentCoverage.coverage}</dd>
          </div>
          <div>
            <dt>Limits</dt>
            <dd>{currentCoverage.limits}</dd>
          </div>
        </dl>
        <div className="button-row">
          <Link
            className="wiki-button"
            to={pairHref(currentPair, term)}
            aria-label={`Open current pair${term ? ` for ${term}` : ''}`}
          >
            Open current pair
          </Link>
          <Link
            className="wiki-button wiki-button--quiet"
            to={pairHref(reversedPair, term)}
            aria-label={`Reverse pair: ${pairLabel(reversedPair)}${term ? ` for ${term}` : ''}`}
          >
            Reverse pair: {pairLabel(reversedPair)}
          </Link>
          {currentSource ? (
            <Link
              className="wiki-button wiki-button--quiet"
              to={`/verb-tables/${currentSource.slug}`}
            >
              Verb tables in {currentSource.name}
            </Link>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="term-links-heading">
        <h2 id="term-links-heading">Keep a term across pair links</h2>
        <p className="muted-note">
          Optionally enter a term. Pair links below and the reverse-pair link will then open that
          term in the selected pair. This preserves a lookup when switching pairs where safe, but
          does not guarantee that the term exists in another language.
        </p>
        <DirectoryTermForm
          term={term}
          onTermChange={(next) => setSearchParams(next, { replace: true })}
        />
      </section>

      <section aria-labelledby="english-source-heading">
        <h2 id="english-source-heading">
          English to other languages ({englishSourcePairs.length})
        </h2>
        <CoverageBlock
          coverage={englishSourceCoverage.coverage}
          limits={englishSourceCoverage.limits}
        />
        <PairDirectoryList pairs={englishSourcePairs} term={term} />
      </section>

      <section aria-labelledby="english-target-heading">
        <h2 id="english-target-heading">
          Other languages to English ({englishTargetPairs.length})
        </h2>
        <CoverageBlock
          coverage={englishTargetCoverage.coverage}
          limits={englishTargetCoverage.limits}
        />
        <PairDirectoryList pairs={englishTargetPairs} term={term} />
      </section>

      <section aria-labelledby="other-pairs-heading">
        <h2 id="other-pairs-heading">
          Pairs without English ({otherPairs.length})
        </h2>
        <CoverageBlock
          coverage={otherCoverage.coverage}
          limits={otherCoverage.limits}
        />
        <p className="muted-note">
          Expand a source language to see its target pairs. Pairs are listed once per source and
          target; same-language pairs are excluded.
        </p>
        <div className="pair-groups">
          {otherPairGroups.map(({ sourceCode, pairs }) => {
            const source = getLanguage(sourceCode)
            if (!source) return null
            return (
              <PairGroup
                key={sourceCode}
                source={source}
                pairs={pairs}
                term={term}
              />
            )
          })}
        </div>
      </section>
    </article>
  )
}
