import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { useApiProviders } from '../../app/ProviderContext'
import { AddToTrainerButton } from '../../components/AddToTrainerButton'
import { BrowserSpeechButton } from '../../components/BrowserSpeechButton'
import { CopyButton } from '../../components/CopyButton'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { ProviderSettingsForm } from '../../components/ProviderSettingsForm'
import { PairProblem } from '../../components/RouteProblems'
import { SaveItemButton } from '../../components/SaveItemButton'
import {
  LANGUAGES,
  getLanguage,
  isLanguageCode,
  pairToSlug,
  parsePairSlug,
  swapLanguagePair,
  withSourceLanguage,
  withTargetLanguage,
  type Language,
  type LanguagePair,
} from '../../data/languages'
import {
  PHRASEBOOK_CATEGORIES,
  PHRASEBOOK_PACKS,
  getPhrasebookPack,
  listPhrasebookPhrases,
  type PhrasebookCategoryId,
  type PhrasebookPack,
  type PhrasebookPhrase,
} from '../../data/phrasebook'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { isApiError, toApiError } from '../../lib/api/errors'
import type { TranslationProvider } from '../../lib/api/providers'
import type { SavedItemSnapshot } from '../../lib/db/schema'
import type { TranslationProgress } from '../../lib/translation/session'
import { ChunkTranslationSession } from '../../lib/translation/session'
import { describeTextTranslationFailure } from '../text/textTranslationErrors'

interface PhraseJobSuccess {
  readonly status: 'success'
  readonly translatedText: string
  readonly progress: TranslationProgress
  readonly provider: TranslationProvider
}

interface PhraseJobLoading {
  readonly status: 'loading'
}

interface PhraseJobError {
  readonly status: 'error'
  readonly error: unknown
}

type PhraseJob = PhraseJobSuccess | PhraseJobLoading | PhraseJobError

function providerKey(provider: TranslationProvider): string {
  return provider.cacheNamespace ?? provider.id
}

function phraseJobKey(
  pair: LanguagePair,
  provider: TranslationProvider,
  phraseId: string,
): string {
  return [pair.source, pair.target, providerKey(provider), phraseId].join('|')
}

export function PhrasebookPage() {
  const { pair: pairSlug } = useParams()
  if (pairSlug) {
    const parsed = parsePairSlug(pairSlug)
    if (!parsed) return <PairProblem slug={pairSlug} />
  }
  return <PhrasebookWorkspace pairSlug={pairSlug} />
}

function PhrasebookWorkspace({ pairSlug }: { pairSlug?: string }) {
  const { preferences, setPair } = usePreferences()
  const { translation } = useApiProviders()
  const navigate = useNavigate()
  const pair = pairSlug ? parsePairSlug(pairSlug) ?? preferences.pair : preferences.pair
  const source = getLanguage(pair.source)
  const target = getLanguage(pair.target)
  if (!source || !target) return <PairProblem slug={pairSlug ?? `${pair.source}-${pair.target}`} />
  return (
    <PhrasebookContent
      pair={pair}
      source={source}
      target={target}
      provider={translation}
      onPairChange={(nextPair) => {
        setPair(nextPair)
        navigate(`/phrasebook/${pairToSlug(nextPair)}`, { replace: true })
      }}
    />
  )
}

function PhrasebookContent({
  pair,
  source,
  target,
  provider,
  onPairChange,
}: {
  pair: LanguagePair
  source: Language
  target: Language
  provider: TranslationProvider
  onPairChange: (pair: LanguagePair) => void
}) {
  useDocumentTitle(`Phrasebook — ${source.name} to ${target.name}`)
  const generatedId = useId()
  const online = useOnlineStatus()
  const sourceSelectId = `${generatedId}-source`
  const targetSelectId = `${generatedId}-target`
  const pack = getPhrasebookPack(pair.source)
  const [activeCategory, setActiveCategory] = useState<PhrasebookCategoryId>(
    PHRASEBOOK_CATEGORIES[0]?.id ?? 'greetings',
  )
  const [jobs, setJobs] = useState<Record<string, PhraseJob>>({})
  const sessionsRef = useRef(new Map<string, ChunkTranslationSession>())
  const mountedRef = useRef(true)
  const pairKey = `${pair.source}-${pair.target}`
  const providerNamespace = providerKey(provider)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      for (const session of sessionsRef.current.values()) session.cancel()
      sessionsRef.current.clear()
    }
  }, [])

  useEffect(() => {
    return () => {
      for (const session of sessionsRef.current.values()) session.cancel()
      sessionsRef.current.clear()
    }
  }, [pairKey, providerNamespace])

  const phrases = useMemo(
    () => (pack ? listPhrasebookPhrases(pair.source, activeCategory) : []),
    [pack, pair.source, activeCategory],
  )

  const translatePhrase = (phrase: PhrasebookPhrase) => {
    const key = phraseJobKey(pair, provider, phrase.id)
    if (sessionsRef.current.has(key)) return
    const currentJob = jobs[key]
    if (currentJob?.status === 'loading' || currentJob?.status === 'success') return

    const session = new ChunkTranslationSession({
      provider,
      source: pair.source,
      target: pair.target,
      text: phrase.text,
    })
    sessionsRef.current.set(key, session)
    setJobs((current) => ({ ...current, [key]: { status: 'loading' } }))

    void session
      .run()
      .then((result) => {
        if (!mountedRef.current) return
        setJobs((current) => ({
          ...current,
          [key]: {
            status: 'success',
            translatedText: result.translatedText,
            progress: result.progress,
            provider,
          },
        }))
      })
      .catch((caught: unknown) => {
        if (!mountedRef.current) return
        const apiError = toApiError(caught, provider.id)
        if (apiError.kind === 'cancelled') return
        setJobs((current) => ({ ...current, [key]: { status: 'error', error: apiError } }))
      })
      .finally(() => {
        sessionsRef.current.delete(key)
      })
  }

  const supportedPackLinks = PHRASEBOOK_PACKS.map((supportedPack) => {
    const language = getLanguage(supportedPack.language)
    if (!language) return null
    const nextPair = withSourceLanguage(pair, language.code)
    return (
      <li key={supportedPack.language}>
        <Link to={`/phrasebook/${pairToSlug(nextPair)}`}>
          {language.name} phrases to {getLanguage(nextPair.target)?.name ?? nextPair.target}
        </Link>
      </li>
    )
  })

  return (
    <article className="wiki-page phrasebook-page">
      <PageTabs />
      <header className="page-header">
        <h1 className="page-title">Phrasebook</h1>
        <p className="phrasebook__lede">
          Reusable situation phrases from curated OpenLex source packs licensed under
          AGPL-3.0-or-later. Target phrases are generated on demand by the current translation
          provider, cached locally, and always labelled as machine translation.
        </p>
      </header>

      <div className="phrasebook__pair-bar">
        <div className="phrasebook__pair-fields">
          <div className="field">
            <label htmlFor={sourceSelectId}>Source language</label>
            <select
              id={sourceSelectId}
              className="lang-select"
              value={pair.source}
              onChange={(event) => {
                if (!isLanguageCode(event.target.value)) return
                onPairChange(withSourceLanguage(pair, event.target.value))
              }}
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="wiki-button wiki-button--quiet phrasebook__swap"
            onClick={() => onPairChange(swapLanguagePair(pair))}
          >
            Swap source and target
          </button>
          <div className="field">
            <label htmlFor={targetSelectId}>Target language</label>
            <select
              id={targetSelectId}
              className="lang-select"
              value={pair.target}
              onChange={(event) => {
                if (!isLanguageCode(event.target.value)) return
                onPairChange(withTargetLanguage(pair, event.target.value))
              }}
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="phrasebook__provider-status">
          Current provider:{' '}
          <a href="#provider-settings">{provider.attribution.name}</a>
        </p>
      </div>

      {pack ? (
        <>
          <PhrasebookAttribution pack={pack} />
          <nav className="phrasebook__categories" aria-label="Phrasebook categories">
            <ul>
              {PHRASEBOOK_CATEGORIES.map((category) => {
                const active = category.id === activeCategory
                return (
                  <li key={category.id}>
                    <button
                      type="button"
                      className={
                        active
                          ? 'phrasebook__category is-active'
                          : 'phrasebook__category'
                      }
                      aria-pressed={active}
                      onClick={() => setActiveCategory(category.id)}
                    >
                      {category.label}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>

          <section
            className="phrasebook__section"
            aria-labelledby={`${generatedId}-category-heading`}
          >
            <h2 id={`${generatedId}-category-heading`}>
              {PHRASEBOOK_CATEGORIES.find((category) => category.id === activeCategory)?.label ??
                'Phrases'}
            </h2>
            <p className="phrasebook__category-description">
              {PHRASEBOOK_CATEGORIES.find((category) => category.id === activeCategory)
                ?.description ?? ''}
            </p>
            <div className="phrasebook__list">
              {phrases.map((phrase) => {
                const key = phraseJobKey(pair, provider, phrase.id)
                return (
                  <PhraseCard
                    key={phrase.id}
                    phrase={phrase}
                    source={source}
                    target={target}
                    pair={pair}
                    pack={pack}
                    provider={provider}
                    job={jobs[key]}
                    offline={!online}
                    onTranslate={() => translatePhrase(phrase)}
                  />
                )
              })}
            </div>
          </section>
        </>
      ) : (
        <Notice
          tone="warning"
          title={`No phrasebook source pack for ${source.name} yet`}
        >
          <p>
            OpenLex currently includes curated source phrase packs for English and German only. No
            phrases are invented for {source.name}. Choose a supported source language below or use
            the text translator for free-form text.
          </p>
          <ul>{supportedPackLinks}</ul>
          <p>
            <Link to={`/text/${pairToSlug(pair)}`}>Open text translation</Link>
          </p>
        </Notice>
      )}

      <ProviderSettingsForm />

      <p className="phrasebook__footnote">
        Source phrases come from OpenLex&apos;s own packs licensed under AGPL-3.0-or-later and have
        not been verified by native speakers. Generated target phrases are machine translations,
        not editorial content. Saved phrases use the same deduplicating local library and trainer
        storage as dictionary items.
      </p>
    </article>
  )
}

function PhrasebookAttribution({ pack }: { pack: PhrasebookPack }) {
  const headingId = useId()
  return (
    <section className="phrasebook__attribution" aria-labelledby={headingId}>
      <h2 id={headingId}>Source pack and licence</h2>
      <p>
        <strong>{pack.title}</strong> — {pack.attribution.name}
      </p>
      <p>
        Licence:{' '}
        <a href={pack.attribution.licenseUrl} target="_blank" rel="noopener noreferrer">
          {pack.attribution.licenseName}
        </a>
        .
      </p>
      <p className="phrasebook__attribution-notice">{pack.attribution.notice}</p>
    </section>
  )
}

function PhraseCard({
  phrase,
  source,
  target,
  pair,
  pack,
  provider,
  job,
  offline,
  onTranslate,
}: {
  phrase: PhrasebookPhrase
  source: Language
  target: Language
  pair: LanguagePair
  pack: PhrasebookPack
  provider: TranslationProvider
  job?: PhraseJob
  offline: boolean
  onTranslate: () => void
}) {
  const headingId = useId()
  const categoryLabel =
    PHRASEBOOK_CATEGORIES.find((category) => category.id === phrase.categoryId)?.label ??
    'Phrasebook'
  const snapshot: SavedItemSnapshot = {
    kind: 'phrase',
    term: phrase.text,
    language: pair.source,
    pair,
    text: phrase.text,
    ...(job?.status === 'success' ? { translation: job.translatedText } : {}),
    labels: ['phrasebook', categoryLabel],
    sourceUrl: pack.attribution.url,
  }

  return (
    <article className="phrase-card" aria-labelledby={headingId}>
      <h3 id={headingId} className="visually-hidden">
        {phrase.text}
      </h3>
      <div className="phrase-card__source">
        <p className="phrase-card__text" lang={source.code} dir={source.direction}>
          {phrase.text}
        </p>
        <div className="phrase-card__actions">
          <CopyButton text={phrase.text} label="Copy source text" />
          <BrowserSpeechButton
            text={phrase.text}
            language={source}
            label="Speak source phrase"
          />
        </div>
      </div>

      {job?.status === 'success' ? (
        <div className="phrase-card__translation">
          <div className="phrase-card__translation-meta">
            <span className="evidence-badge">Machine translation</span>
            <span>
              <span lang={source.code} dir={source.direction}>
                {source.name}
              </span>{' '}
              →{' '}
              <span lang={target.code} dir={target.direction}>
                {target.name}
              </span>
            </span>
          </div>
          <p
            className="phrase-card__translated"
            lang={target.code}
            dir={target.direction}
          >
            {job.translatedText}
          </p>
          <p className="translation-provider">
            Machine translation by{' '}
            <a href={job.provider.attribution.url} target="_blank" rel="noopener noreferrer">
              {job.provider.attribution.name}
            </a>
            . {job.provider.attribution.notice}
            {job.progress.cachedChunks > 0
              ? ' This result came from the local translation cache, not a new provider request.'
              : ''}
          </p>
          <p className="translation-disclaimer">
            This is a machine translation, not an editorial or native-speaker translation. Review it
            before relying on it.
          </p>
          <div className="phrase-card__actions">
            <CopyButton text={job.translatedText} label="Copy translation" />
            <BrowserSpeechButton
              text={job.translatedText}
              language={target}
              label="Speak translation"
            />
            <SaveItemButton
              snapshot={snapshot}
              ariaLabel={`phrasebook phrase “${phrase.text}”`}
            />
            <AddToTrainerButton
              snapshot={snapshot}
              ariaLabel={`phrasebook phrase “${phrase.text}”`}
            />
          </div>
        </div>
      ) : job?.status === 'loading' ? (
        <p className="phrase-card__status" role="status">
          Translating with {provider.attribution.name}…
        </p>
      ) : job?.status === 'error' ? (
        <PhraseJobErrorNotice error={job.error} offline={offline} onRetry={onTranslate} />
      ) : (
        <div className="phrase-card__actions phrase-card__actions--translate">
          <button type="button" className="wiki-button" onClick={onTranslate}>
            Translate to {target.name}
          </button>
        </div>
      )}
    </article>
  )
}

function PhraseJobErrorNotice({
  error,
  offline,
  onRetry,
}: {
  error: unknown
  offline: boolean
  onRetry: () => void
}) {
  const copy = describeTextTranslationFailure(error, offline)
  const apiError = isApiError(error) ? error : null
  const safeToRetry = copy.canRetry && apiError?.kind !== 'quota' && apiError?.kind !== 'config'
  return (
    <Notice tone="error" title={copy.title} role="alert">
      <p>{copy.message}</p>
      {safeToRetry ? (
        <div className="button-row">
          <button type="button" className="wiki-button" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : null}
    </Notice>
  )
}
