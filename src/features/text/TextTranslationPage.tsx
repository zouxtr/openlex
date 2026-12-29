import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { useApiProviders } from '../../app/ProviderContext'
import { BrowserSpeechButton } from '../../components/BrowserSpeechButton'
import { CopyButton } from '../../components/CopyButton'
import { SwapIcon } from '../../components/Icons'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { ProviderSettingsForm } from '../../components/ProviderSettingsForm'
import { PairProblem } from '../../components/RouteProblems'
import { VoiceInputButton } from '../../components/VoiceInputButton'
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
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { toApiError } from '../../lib/api/errors'
import type { TranslationProvider } from '../../lib/api/providers'
import { saveTranslationHistory } from '../../lib/db/translationHistory'
import type { SourceLanguageResolution } from '../../lib/translation/sourceResolution'
import { resolveTranslationSource } from '../../lib/translation/sourceResolution'
import {
  ChunkTranslationSession,
  type TranslationProgress,
  type TranslationRunResult,
} from '../../lib/translation/session'
import { describeTextTranslationFailure } from './textTranslationErrors'

type JobStatus = 'idle' | 'running' | 'success' | 'error' | 'cancelled'

interface CompletedTranslation {
  readonly result: TranslationRunResult
  readonly provider: TranslationProvider
  readonly pair: LanguagePair
}

function countCharacters(text: string): number {
  return Array.from(text).length
}

function chunkLabel(count: number): string {
  return count === 1 ? 'chunk' : 'chunks'
}

export function TextTranslationPage() {
  const { pair: pairSlug = '' } = useParams()
  const pair = parsePairSlug(pairSlug)
  if (!pair) return <PairProblem slug={pairSlug} />
  return <TextTranslationWorkspace pair={pair} />
}

function TextTranslationWorkspace({ pair }: { pair: LanguagePair }) {
  const source = getLanguage(pair.source)
  const target = getLanguage(pair.target)
  if (!source || !target) return <PairProblem slug={`${pair.source}-${pair.target}`} />
  return <TextTranslationForm pair={pair} source={source} target={target} />
}

function TextTranslationForm({
  pair,
  source,
  target,
}: {
  pair: LanguagePair
  source: Language
  target: Language
}) {
  useDocumentTitle(`Text translation — ${source.name} to ${target.name}`)
  const navigate = useNavigate()
  const location = useLocation()
  const { setPair } = usePreferences()
  const { translation } = useApiProviders()
  const online = useOnlineStatus()
  const generatedId = useId()
  const sourceSelectId = `${generatedId}-source`
  const targetSelectId = `${generatedId}-target`
  const textareaId = `${generatedId}-text`
  const autoDetectId = `${generatedId}-detect`

  const [text, setText] = useState(
    () => new URLSearchParams(location.search).get('text') ?? '',
  )
  const [autoDetect, setAutoDetect] = useState(false)
  const [confirmation, setConfirmation] = useState<SourceLanguageResolution | null>(null)
  const [inputError, setInputError] = useState('')
  const [status, setStatus] = useState<JobStatus>('idle')
  const [progress, setProgress] = useState<TranslationProgress | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [result, setResult] = useState<CompletedTranslation | null>(null)
  const [historyWarning, setHistoryWarning] = useState('')

  const sessionRef = useRef<ChunkTranslationSession | null>(null)
  const jobTokenRef = useRef(0)
  const pairKey = `${pair.source}-${pair.target}`
  const previousPairKeyRef = useRef(pairKey)

  const isRunning = status === 'running'

  useEffect(() => {
    return () => {
      jobTokenRef.current += 1
      sessionRef.current?.cancel()
    }
  }, [])

  useEffect(() => {
    const previous = previousPairKeyRef.current
    previousPairKeyRef.current = pairKey
    if (previous === pairKey) return
    setConfirmation(null)
    setInputError('')
    setHistoryWarning('')
    const session = sessionRef.current
    const matchesSession =
      session !== null && session.source === pair.source && session.target === pair.target
    if (session && !matchesSession) {
      jobTokenRef.current += 1
      session.cancel()
      sessionRef.current = null
    }
    if (!matchesSession) {
      setStatus('idle')
      setProgress(null)
      setError(null)
      setResult(null)
    }
  }, [pairKey, pair.source, pair.target])

  const updatePair = (nextPair: LanguagePair) => {
    setPair(nextPair)
    const nextPath = `/text/${pairToSlug(nextPair)}`
    navigate(nextPath, { replace: true })
  }

  const clearJobState = () => {
    jobTokenRef.current += 1
    sessionRef.current?.cancel()
    sessionRef.current = null
    setStatus('idle')
    setProgress(null)
    setError(null)
    setResult(null)
    setHistoryWarning('')
  }

  const handleTextChange = (nextText: string) => {
    clearJobState()
    setText(nextText)
    setConfirmation(null)
    setInputError('')
  }

  const appendTranscript = (transcript: string) => {
    clearJobState()
    setText((current) => {
      if (!current.trim()) return transcript
      return /\s$/u.test(current) ? `${current}${transcript}` : `${current} ${transcript}`
    })
    setConfirmation(null)
    setInputError('')
  }

  const handleClear = () => {
    clearJobState()
    setText('')
    setConfirmation(null)
    setInputError('')
  }

  const handleSwap = () => {
    const nextPair = swapLanguagePair(pair)
    if (result && status === 'success') {
      clearJobState()
      setText(result.result.translatedText)
      setConfirmation(null)
      setInputError('')
    }
    updatePair(nextPair)
  }

  const finishSuccess = async (
    session: ChunkTranslationSession,
    jobPair: LanguagePair,
    runResult: TranslationRunResult,
    token: number,
  ) => {
    if (token !== jobTokenRef.current) return
    const completed: CompletedTranslation = {
      result: runResult,
      provider: session.provider,
      pair: jobPair,
    }
    setResult(completed)
    setStatus('success')
    setProgress(runResult.progress)
    try {
      await saveTranslationHistory(
        {
          pair: jobPair,
          sourceText: session.text,
          translatedText: runResult.translatedText,
          providerId: session.provider.id,
          providerLabel: session.provider.label,
          providerAttributionName: session.provider.attribution.name,
          chunkCount: runResult.progress.totalChunks,
          cachedChunks: runResult.progress.cachedChunks,
          providerChunks: runResult.progress.providerChunks,
          sourceCharacters: runResult.sourceCharacters,
          providerCharacters: runResult.providerCharacters,
        },
        runResult.createdAt,
      )
    } catch {
      if (token === jobTokenRef.current) {
        setHistoryWarning(
          'The translation succeeded, but its history entry could not be saved in this browser.',
        )
      }
    }
  }

  const runSession = async (
    session: ChunkTranslationSession,
    jobPair: LanguagePair,
    token: number,
  ) => {
    try {
      const runResult = await session.run()
      await finishSuccess(session, jobPair, runResult, token)
    } catch (caught) {
      if (token !== jobTokenRef.current) return
      const apiError = toApiError(caught, session.provider.id)
      setError(apiError)
      setProgress(session.progress)
      setStatus(apiError.kind === 'cancelled' ? 'cancelled' : 'error')
    }
  }

  const startTranslation = (jobPair: LanguagePair, sourceText: string) => {
    if (sessionRef.current?.isRunning) return
    const token = jobTokenRef.current + 1
    jobTokenRef.current = token
    setConfirmation(null)
    setInputError('')
    setHistoryWarning('')
    setError(null)
    setResult(null)
    setStatus('running')

    const session = new ChunkTranslationSession({
      provider: translation,
      source: jobPair.source,
      target: jobPair.target,
      text: sourceText,
      onProgress: (nextProgress) => {
        if (token === jobTokenRef.current) setProgress(nextProgress)
      },
    })
    sessionRef.current = session
    setProgress(session.progress)
    void runSession(session, jobPair, token)
  }

  const submitWithConfirmed = (confirmed: Parameters<typeof resolveTranslationSource>[2]) => {
    if (isRunning || sessionRef.current?.isRunning) return
    if (!text.trim()) {
      setInputError('Enter some text to translate.')
      return
    }
    const choice = autoDetect ? 'detect' : pair.source
    const resolution = resolveTranslationSource(text, choice, confirmed)
    if (!resolution.canSubmit || !resolution.sourceLanguage) {
      if (resolution.requiresConfirmation && resolution.detection?.language) {
        setConfirmation(resolution)
        setInputError('')
      } else {
        setConfirmation(null)
        setInputError(resolution.message ?? 'Choose a source language before translating.')
      }
      return
    }

    const resolvedSource = resolution.sourceLanguage
    if (resolvedSource === pair.target) {
      const detectedName = getLanguage(resolvedSource)?.name ?? resolvedSource
      setConfirmation(null)
      setInputError(
        `The source language resolved to ${detectedName}, which is already the target language. Choose another target language or turn off automatic detection.`,
      )
      return
    }

    setConfirmation(null)
    setInputError('')
    const jobPair: LanguagePair = { source: resolvedSource, target: pair.target }
    if (jobPair.source !== pair.source) {
      setPair(jobPair)
      navigate(`/text/${pairToSlug(jobPair)}`, { replace: true })
    }
    startTranslation(jobPair, text)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submitWithConfirmed(null)
  }

  const handleConfirmDetection = () => {
    const detected = confirmation?.detection?.language
    if (!detected) return
    submitWithConfirmed(detected)
  }

  const handleRetry = () => {
    const session = sessionRef.current
    if (!session || session.isRunning) return
    const token = jobTokenRef.current + 1
    jobTokenRef.current = token
    setStatus('running')
    setError(null)
    setHistoryWarning('')
    const jobPair: LanguagePair = { source: session.source, target: session.target }
    void runSession(session, jobPair, token)
  }

  const handleCancel = () => {
    const session = sessionRef.current
    if (!session?.isRunning) return
    session.cancel()
  }

  const characterCount = countCharacters(text)
  const activeProgress = progress
  const failure = error !== null && (status === 'error' || status === 'cancelled')
    ? describeTextTranslationFailure(error, !online)
    : null
  const displayedPair = result ? result.pair : pair
  const displayedSource = getLanguage(displayedPair.source) ?? source
  const displayedTarget = getLanguage(displayedPair.target) ?? target
  const detectedLanguage = confirmation?.detection?.language
    ? getLanguage(confirmation.detection.language)
    : undefined

  return (
    <article className="wiki-page text-translation-page">
      <PageTabs active="text" />
      <header className="page-header">
        <h1 className="page-title">Text translation</h1>
        <p className="text-translation__lede">
          Translate free-form text with sentence-aware chunking, progress and cancellation.
          Machine translation is generated by the current provider and is not an editorial or
          native-speaker translation.
        </p>
      </header>

      <div className="text-translation__pair-bar">
        <div className="text-translation__pair-fields">
          <div className="field">
            <label htmlFor={sourceSelectId}>Source language</label>
            <select
              id={sourceSelectId}
              className="lang-select"
              value={pair.source}
              disabled={isRunning}
              onChange={(event) => {
                if (!isLanguageCode(event.target.value)) return
                updatePair(withSourceLanguage(pair, event.target.value))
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
            className="icon-button text-translation__swap"
            aria-label="Swap languages"
            title="Swap languages"
            disabled={isRunning}
            onClick={handleSwap}
          >
            <SwapIcon size={17} />
          </button>
          <div className="field">
            <label htmlFor={targetSelectId}>Target language</label>
            <select
              id={targetSelectId}
              className="lang-select"
              value={pair.target}
              disabled={isRunning}
              onChange={(event) => {
                if (!isLanguageCode(event.target.value)) return
                updatePair(withTargetLanguage(pair, event.target.value))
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
        <p className="text-translation__provider-status">
          Current provider:{' '}
          <a href="#provider-settings" className="text-translation__provider-link">
            {translation.attribution.name}
          </a>
        </p>
      </div>

      <form className="text-translation__form" onSubmit={handleSubmit}>
        <div className="text-translation__panes">
          <section
            className="text-pane text-pane--input"
            aria-labelledby={`${generatedId}-input-heading`}
          >
            <div className="text-pane__header">
              <h2 id={`${generatedId}-input-heading`}>Source text</h2>
              <span className="text-pane__language">
                <span lang={source.code} dir={source.direction}>
                  {source.name}
                </span>
                {autoDetect ? ' (auto-detect)' : ''}
              </span>
            </div>
            <label className="visually-hidden" htmlFor={textareaId}>
              Text to translate
            </label>
            <textarea
              id={textareaId}
              className="text-translation__textarea"
              value={text}
              onChange={(event) => handleTextChange(event.target.value)}
              placeholder={`Type or paste ${source.name} text to translate…`}
              lang={autoDetect ? undefined : source.code}
              dir={autoDetect ? undefined : source.direction}
              rows={10}
              spellCheck
              disabled={isRunning}
            />
            <div className="text-pane__meta">
              <span className="text-translation__count">
                {characterCount} {characterCount === 1 ? 'character' : 'characters'}
              </span>
              <VoiceInputButton language={source} onTranscript={(value, isFinal) => {
                if (isFinal) appendTranscript(value)
              }} />
            </div>
            <label className="text-translation__detect" htmlFor={autoDetectId}>
              <input
                id={autoDetectId}
                type="checkbox"
                checked={autoDetect}
                disabled={isRunning}
                onChange={(event) => {
                  setAutoDetect(event.target.checked)
                  setConfirmation(null)
                  setInputError('')
                }}
              />
              <span>
                Auto-detect source language before translating
                <span className="text-translation__detect-hint">
                  Low-confidence detections ask for confirmation before any text is sent.
                </span>
              </span>
            </label>
            <div className="button-row text-translation__actions">
              <button
                type="submit"
                className="wiki-button"
                disabled={isRunning || !text.trim()}
              >
                {isRunning ? 'Translating…' : 'Translate'}
              </button>
              {isRunning ? (
                <button
                  type="button"
                  className="wiki-button wiki-button--quiet"
                  onClick={handleCancel}
                >
                  Cancel translation
                </button>
              ) : null}
              <button
                type="button"
                className="wiki-button wiki-button--quiet"
                disabled={!text && !result && !error}
                onClick={handleClear}
              >
                Clear
              </button>
            </div>
          </section>

          <section
            className="text-pane text-pane--output"
            aria-labelledby={`${generatedId}-output-heading`}
          >
            <div className="text-pane__header">
              <h2 id={`${generatedId}-output-heading`}>Translation</h2>
              <span className="text-pane__language">
                <span lang={displayedTarget.code} dir={displayedTarget.direction}>
                  {displayedTarget.name}
                </span>
              </span>
            </div>

            {confirmation ? (
              <div className="text-translation__confirmation" role="status" aria-live="polite">
                <Notice tone="warning" title="Confirm detected source language">
                  <p>
                    {confirmation.message ??
                      'The detected source language has low confidence and needs confirmation.'}
                  </p>
                  {detectedLanguage ? (
                    <p>
                      Detected language:{' '}
                      <strong lang={detectedLanguage.code} dir={detectedLanguage.direction}>
                        {detectedLanguage.name}
                      </strong>
                    </p>
                  ) : null}
                  <div className="button-row">
                    <button
                      type="button"
                      className="wiki-button"
                      onClick={handleConfirmDetection}
                    >
                      {detectedLanguage
                        ? `Use ${detectedLanguage.name} as source`
                        : 'Use detected language'}
                    </button>
                    <button
                      type="button"
                      className="wiki-button wiki-button--quiet"
                      onClick={() => setConfirmation(null)}
                    >
                      Cancel detection
                    </button>
                  </div>
                </Notice>
              </div>
            ) : null}

            {inputError ? (
              <Notice tone="warning" title="Check the source text" role="status">
                {inputError}
              </Notice>
            ) : null}

            {isRunning && activeProgress ? (
              <div className="text-translation__progress" role="status" aria-live="polite">
                <p>
                  Translating {activeProgress.totalChunks}{' '}
                  {chunkLabel(activeProgress.totalChunks)}: {activeProgress.completedChunks}{' '}
                  complete, {activeProgress.cachedChunks} cached,{' '}
                  {activeProgress.providerChunks} from provider.
                </p>
                <progress
                  max={Math.max(1, activeProgress.totalChunks)}
                  value={activeProgress.completedChunks}
                  aria-label="Translation progress"
                />
              </div>
            ) : null}

            {failure ? (
              <>
                <Notice
                  tone={status === 'cancelled' ? 'warning' : 'error'}
                  title={failure.title}
                  role="alert"
                >
                  {failure.message}
                </Notice>
                {failure.canRetry ? (
                  <div className="button-row">
                    <button
                      type="button"
                      className="wiki-button"
                      onClick={handleRetry}
                    >
                      {status === 'cancelled' ? 'Resume translation' : 'Try again'}
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}

            {status === 'success' && result ? (
              <div className="text-translation__result">
                <div className="text-translation__result-meta">
                  <span className="evidence-badge">Machine translation</span>
                  <span className="text-translation__result-pair">
                    <span lang={displayedSource.code} dir={displayedSource.direction}>
                      {displayedSource.name}
                    </span>{' '}
                    →{' '}
                    <span lang={displayedTarget.code} dir={displayedTarget.direction}>
                      {displayedTarget.name}
                    </span>
                  </span>
                </div>
                <p
                  className="text-translation__output"
                  lang={displayedTarget.code}
                  dir={displayedTarget.direction}
                >
                  {result.result.translatedText}
                </p>
                <p className="translation-provider">
                  Machine translation by{' '}
                  <a
                    href={result.provider.attribution.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {result.provider.attribution.name}
                  </a>
                  . {result.provider.attribution.notice}
                </p>
                <p className="translation-disclaimer">
                  This is a machine translation, not an editorial or native-speaker translation.
                  Review it before relying on it.
                </p>
                <div className="button-row text-translation__result-actions">
                  <CopyButton text={result.result.translatedText} label="Copy translation" />
                  <BrowserSpeechButton
                    text={result.result.translatedText}
                    language={displayedTarget}
                    label="Speak translation (browser fallback)"
                  />
                </div>
                <div className="text-translation__usage">
                  <p>
                    <strong>Local usage estimate:</strong> about{' '}
                    {result.result.providerCharacters} source characters sent to{' '}
                    {result.provider.attribution.name} in this job (
                    {result.result.progress.providerChunks}{' '}
                    {chunkLabel(result.result.progress.providerChunks)} from provider,{' '}
                    {result.result.progress.cachedChunks} cached of{' '}
                    {result.result.progress.totalChunks} total). The full source text has{' '}
                    {result.result.sourceCharacters} characters.
                  </p>
                  <p>
                    This estimate is local and non-authoritative; provider counting and limits may
                    differ.
                    {result.provider.limits.dailyCharacterLimit
                      ? ` ${result.provider.attribution.name} publishes a free allowance of about ${result.provider.limits.dailyCharacterLimit.toLocaleString()} characters per day, which this browser does not track.`
                      : ''}
                  </p>
                </div>
                {historyWarning ? (
                  <Notice tone="warning" title="History not saved">
                    {historyWarning}
                  </Notice>
                ) : null}
              </div>
            ) : null}

            {!confirmation &&
            !inputError &&
            !failure &&
            !isRunning &&
            status !== 'success' ? (
              <p className="text-translation__placeholder">
                Your translation will appear here. You can copy it or use browser speech after a
                successful translation.
              </p>
            ) : null}
          </section>
        </div>
      </form>

      <ProviderSettingsForm />

      <p className="text-translation__footnote">
        Large inputs are split at sentence and word boundaries into chunks of at most 450 UTF-8
        bytes. Line breaks and whitespace around chunks are preserved when the result is
        reassembled. Successful jobs are recorded in local translation history only; cancelled
        and failed jobs are not saved.
      </p>
    </article>
  )
}
