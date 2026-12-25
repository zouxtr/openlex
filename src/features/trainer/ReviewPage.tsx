import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type FormEvent,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AudioControl } from '../../components/AudioControl'
import { BrowserSpeechButton, isBrowserSpeechSupported } from '../../components/BrowserSpeechButton'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { getLanguage } from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { isApiError } from '../../lib/api/errors'
import {
  ensureDefaultTrainerDeck,
  getTrainerDeck,
  listTrainerCards,
  listTrainerDecks,
  reviewTrainerCard,
} from '../../lib/db/trainer'
import type {
  TrainerAudioReference,
  TrainerCard,
  TrainerDeck,
  TrainerMode,
  TrainerRating,
} from '../../lib/db/schema'
import type { MediaReference } from '../../lib/lexical/models'
import { checkTypedAnswer, type AccentPolicy } from '../../lib/trainer/answerCheck'
import {
  buildMultipleChoiceQuestion,
  isMultipleChoiceCorrect,
  type MultipleChoiceQuestion,
} from '../../lib/trainer/quiz'
import {
  getDeckCounts,
  getReviewQueue,
  isNewCard,
  type TrainerDeckCounts,
} from '../../lib/trainer/scheduler'
import { getListeningCapability } from '../../lib/trainer/listening'
import { DEFAULT_TRAINER_DECK_ID } from '../../lib/trainer/cards'

const MODES: readonly { readonly id: TrainerMode; readonly label: string }[] = [
  { id: 'flashcard', label: 'Flashcard' },
  { id: 'multiple-choice', label: 'Multiple choice' },
  { id: 'typed', label: 'Typed answer' },
  { id: 'listening', label: 'Listening' },
]

const RATING_KEYS: Record<string, TrainerRating> = {
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
}

function isTrainerMode(value: string | null): value is TrainerMode {
  return MODES.some((mode) => mode.id === value)
}

function modeLabel(mode: TrainerMode): string {
  return MODES.find((item) => item.id === mode)?.label ?? mode
}

function formatError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(
    target.closest('input, textarea, select, [contenteditable="true"]'),
  )
}

function isActivatableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('button:not(:disabled), a[href]'))
}

function toMediaReferences(audio: readonly TrainerAudioReference[]): MediaReference[] {
  return audio.map((item) => ({
    kind: 'audio' as const,
    url: item.url,
    ...(item.mimeType ? { mimeType: item.mimeType } : {}),
    ...(item.title ? { title: item.title } : {}),
    ...(item.provider ? { provider: item.provider } : {}),
  }))
}

function RatingButtons({
  busy,
  onRate,
}: {
  readonly busy: boolean
  readonly onRate: (rating: TrainerRating) => void
}) {
  const ratings: readonly { readonly id: TrainerRating; readonly label: string; readonly key: string }[] =
    [
      { id: 'again', label: 'Again', key: '1' },
      { id: 'hard', label: 'Hard', key: '2' },
      { id: 'good', label: 'Good', key: '3' },
      { id: 'easy', label: 'Easy', key: '4' },
    ]
  return (
    <div className="trainer-ratings" role="group" aria-label="Rate this card">
      {ratings.map((rating) => (
        <button
          key={rating.id}
          type="button"
          className="wiki-button trainer-rating-button"
          disabled={busy}
          onClick={() => onRate(rating.id)}
        >
          <span className="kbd" aria-hidden="true">
            {rating.key}
          </span>{' '}
          {rating.label}
        </button>
      ))}
    </div>
  )
}

function CardLanguageText({
  text,
  code,
  direction,
  className,
}: {
  readonly text: string
  readonly code?: string
  readonly direction?: string
  readonly className?: string
}) {
  return (
    <span className={className} lang={code} dir={direction}>
      {text}
    </span>
  )
}

interface ReviewCardProps {
  readonly card: TrainerCard
  readonly pool: readonly TrainerCard[]
  readonly mode: TrainerMode
  readonly speechSupported: boolean
  readonly busy: boolean
  readonly onReviewed: (rating: TrainerRating, correct: boolean) => void
  readonly onSwitchMode: (mode: TrainerMode) => void
  readonly onSkip: () => void
}

function ReviewCard({
  card,
  pool,
  mode,
  speechSupported,
  busy,
  onReviewed,
  onSwitchMode,
  onSkip,
}: ReviewCardProps) {
  if (mode === 'multiple-choice') {
    return (
      <MultipleChoiceCard
        card={card}
        pool={pool}
        busy={busy}
        onReviewed={onReviewed}
        onSwitchMode={onSwitchMode}
        onSkip={onSkip}
      />
    )
  }
  if (mode === 'typed') {
    return <TypedCard card={card} busy={busy} onReviewed={onReviewed} />
  }
  return (
    <RevealCard
      card={card}
      mode={mode === 'listening' ? 'listening' : 'flashcard'}
      speechSupported={speechSupported}
      busy={busy}
      onReviewed={onReviewed}
      onSwitchMode={onSwitchMode}
    />
  )
}

function RevealCard({
  card,
  mode,
  speechSupported,
  busy,
  onReviewed,
  onSwitchMode,
}: {
  readonly card: TrainerCard
  readonly mode: 'flashcard' | 'listening'
  readonly speechSupported: boolean
  readonly busy: boolean
  readonly onReviewed: (rating: TrainerRating, correct: boolean) => void
  readonly onSwitchMode: (mode: TrainerMode) => void
}) {
  const promptId = useId()
  const [revealed, setRevealed] = useState(false)
  const sourceLanguage = getLanguage(card.source.pair.source)
  const targetLanguage = getLanguage(card.source.pair.target)
  const capability = useMemo(
    () => getListeningCapability(card, { speechSupported }),
    [card, speechSupported],
  )

  const rate = useCallback(
    (rating: TrainerRating) => {
      if (busy || !revealed) return
      onReviewed(rating, rating !== 'again')
    },
    [busy, revealed, onReviewed],
  )

  useEffect(() => {
    if (mode !== 'flashcard' && mode !== 'listening') return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return
      }
      if (isTypingTarget(event.target)) return
      if (!revealed) {
        if (event.key === ' ' || event.key === 'Enter') {
          if (isActivatableTarget(event.target)) return
          event.preventDefault()
          setRevealed(true)
        }
        return
      }
      const rating = RATING_KEYS[event.key]
      if (rating) {
        event.preventDefault()
        rate(rating)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [mode, revealed, rate])

  if (mode === 'listening' && !capability.available) {
    return (
      <Notice tone="warning" title="Listening review unavailable">
        <p>{capability.reason}</p>
        <div className="button-row">
          <button
            type="button"
            className="wiki-button"
            onClick={() => onSwitchMode('flashcard')}
          >
            Switch to flashcard review
          </button>
        </div>
      </Notice>
    )
  }

  return (
    <section className="trainer-review-card" aria-labelledby={promptId}>
      {mode === 'listening' && capability.available ? (
        <div className="trainer-listening">
          <h2 id={promptId} className="trainer-review-card__label">
            Listen and recall
          </h2>
          {capability.retainedAudio.length > 0 ? (
            <div className="trainer-listening__retained">
              <AudioControl
                audio={toMediaReferences(capability.retainedAudio)}
                label="Play retained pronunciation"
              />
              <p className="muted-note">
                Retained pronunciation audio saved with this card from its Wikimedia source.
              </p>
            </div>
          ) : null}
          {capability.source === 'browser-speech' ||
          capability.source === 'retained-audio-and-speech' ? (
            <div className="trainer-listening__fallback">
              {sourceLanguage ? (
                <BrowserSpeechButton
                  text={card.front}
                  language={sourceLanguage}
                  label="Play browser voice (fallback)"
                />
              ) : null}
              <p className="muted-note">
                Browser voice is a fallback generated on this device, not retained card audio or
                PONS audio.
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <p className="trainer-review-card__label" id={promptId}>
            Prompt
          </p>
          <p className="trainer-review-card__prompt">
            <CardLanguageText
              text={card.front}
              code={sourceLanguage?.code}
              direction={sourceLanguage?.direction}
            />
          </p>
        </>
      )}

      {!revealed ? (
        <button
          type="button"
          className="wiki-button trainer-reveal-button"
          onClick={() => setRevealed(true)}
        >
          Show answer
        </button>
      ) : (
        <div className="trainer-review-card__answer">
          {mode === 'listening' ? (
            <p className="trainer-review-card__prompt">
              <CardLanguageText
                text={card.front}
                code={sourceLanguage?.code}
                direction={sourceLanguage?.direction}
              />
            </p>
          ) : null}
          <p className="trainer-review-card__label">Answer</p>
          <p className="trainer-review-card__back">
            <CardLanguageText
              text={card.back}
              code={targetLanguage?.code}
              direction={targetLanguage?.direction}
            />
          </p>
          <p className="trainer-review-card__context">{card.context}</p>
          <RatingButtons busy={busy} onRate={rate} />
        </div>
      )}

      <p className="trainer-review-card__keys">
        Keyboard: Space or Enter shows the answer; 1 Again, 2 Hard, 3 Good, 4 Easy.
      </p>
    </section>
  )
}

function MultipleChoiceCard({
  card,
  pool,
  busy,
  onReviewed,
  onSwitchMode,
  onSkip,
}: {
  readonly card: TrainerCard
  readonly pool: readonly TrainerCard[]
  readonly busy: boolean
  readonly onReviewed: (rating: TrainerRating, correct: boolean) => void
  readonly onSwitchMode: (mode: TrainerMode) => void
  readonly onSkip: () => void
}) {
  const promptId = useId()
  const sourceLanguage = getLanguage(card.source.pair.source)
  const result = useMemo(
    () => buildMultipleChoiceQuestion(card, pool),
    [card, pool],
  )
  const [selected, setSelected] = useState<number | null>(null)
  const [answered, setAnswered] = useState(false)

  const question: MultipleChoiceQuestion | null =
    result.status === 'ready' ? result.question : null

  const choose = useCallback(
    (index: number) => {
      if (!question || answered || busy) return
      setSelected(index)
      setAnswered(true)
    },
    [answered, busy, question],
  )

  const correct =
    question !== null &&
    selected !== null &&
    isMultipleChoiceCorrect(question, selected)

  const handleContinue = useCallback(() => {
    if (!answered || selected === null || busy) return
    onReviewed(correct ? 'good' : 'again', correct)
  }, [answered, busy, correct, onReviewed, selected])

  useEffect(() => {
    if (!question) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return
      }
      if (isTypingTarget(event.target)) return
      if (answered) {
        if (event.key === ' ' || event.key === 'Enter') {
          if (isActivatableTarget(event.target)) return
          event.preventDefault()
          handleContinue()
        }
        return
      }
      if (/^[1-9]$/.test(event.key)) {
        const index = Number(event.key) - 1
        if (index < question.options.length) {
          event.preventDefault()
          choose(index)
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [answered, choose, handleContinue, question])

  if (result.status !== 'ready' || !question) {
    return (
      <Notice tone="warning" title="Not enough distractors for multiple choice">
        <p>{result.status === 'insufficient-distractors' ? result.message : ''}</p>
        <p className="muted-note">
          Multiple choice uses other locally saved cards with a different answer for the same
          language pair. It never repeats an answer or invents distractors.
        </p>
        <div className="button-row">
          <button
            type="button"
            className="wiki-button"
            onClick={() => onSwitchMode('flashcard')}
          >
            Switch to flashcard review
          </button>
          <button
            type="button"
            className="wiki-button wiki-button--quiet"
            onClick={onSkip}
            disabled={busy}
          >
            Skip this card
          </button>
        </div>
      </Notice>
    )
  }

  const correctAnswer = question.options[question.correctIndex] ?? card.back

  return (
    <section className="trainer-review-card" aria-labelledby={promptId}>
      <p className="trainer-review-card__label" id={promptId}>
        Choose the answer
      </p>
      <p className="trainer-review-card__prompt">
        <CardLanguageText
          text={card.front}
          code={sourceLanguage?.code}
          direction={sourceLanguage?.direction}
        />
      </p>
      <div className="trainer-options" role="group" aria-labelledby={promptId}>
        {question.options.map((option, index) => {
          const isSelected = selected === index
          const isCorrectOption = index === question.correctIndex
          const className = [
            'trainer-option',
            answered && isCorrectOption ? 'is-correct' : '',
            answered && isSelected && !isCorrectOption ? 'is-incorrect' : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <button
              key={`${option}-${index}`}
              type="button"
              className={className}
              disabled={answered || busy}
              aria-pressed={isSelected}
              onClick={() => choose(index)}
            >
              <span className="kbd" aria-hidden="true">
                {index + 1}
              </span>{' '}
              {option}
            </button>
          )
        })}
      </div>
      {answered ? (
        <div className="trainer-review-card__answer">
          <p
            className={correct ? 'trainer-feedback is-correct' : 'trainer-feedback is-incorrect'}
            role="status"
          >
            {correct
              ? 'Correct.'
              : `Incorrect — the correct answer is “${correctAnswer}”.`}
          </p>
          <p className="trainer-review-card__context">{card.context}</p>
          <button
            type="button"
            className="wiki-button"
            disabled={busy}
            onClick={() => handleContinue()}
          >
            Continue
          </button>
        </div>
      ) : null}
      <p className="trainer-review-card__keys">
        Keyboard: press 1–{question.options.length} to choose; Enter or Space continues after
        answering.
      </p>
    </section>
  )
}

function TypedCard({
  card,
  busy,
  onReviewed,
}: {
  readonly card: TrainerCard
  readonly busy: boolean
  readonly onReviewed: (rating: TrainerRating, correct: boolean) => void
}) {
  const promptId = useId()
  const inputId = useId()
  const policyId = useId()
  const sourceLanguage = getLanguage(card.source.pair.source)
  const [answer, setAnswer] = useState('')
  const [accentPolicy, setAccentPolicy] = useState<AccentPolicy>('required')
  const [result, setResult] = useState<ReturnType<typeof checkTypedAnswer> | null>(null)
  const [answered, setAnswered] = useState(false)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (answered && result) {
      onReviewed(result.correct ? 'good' : 'again', result.correct)
      return
    }
    const next = checkTypedAnswer(answer, card.back, { accentPolicy })
    setResult(next)
    if (next.status !== 'empty') setAnswered(true)
  }

  return (
    <section className="trainer-review-card" aria-labelledby={promptId}>
      <p className="trainer-review-card__label" id={promptId}>
        Type the answer
      </p>
      <p className="trainer-review-card__prompt">
        <CardLanguageText
          text={card.front}
          code={sourceLanguage?.code}
          direction={sourceLanguage?.direction}
        />
      </p>
      <form className="trainer-typed" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor={inputId}>Your answer</label>
          <input
            id={inputId}
            type="text"
            value={answer}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={answered || busy}
            onChange={(event) => {
              setAnswer(event.target.value)
              setResult(null)
            }}
          />
        </div>
        <div className="form-field">
          <label htmlFor={policyId}>Accent marks</label>
          <select
            id={policyId}
            value={accentPolicy}
            disabled={answered || busy}
            onChange={(event) => {
              setAccentPolicy(event.target.value === 'optional' ? 'optional' : 'required')
              setResult(null)
            }}
          >
            <option value="required">Required — missing accents are near misses</option>
            <option value="optional">Optional — accept missing accents</option>
          </select>
        </div>
        {result ? (
          <p
            className={
              result.correct
                ? 'trainer-feedback is-correct'
                : result.nearMiss
                  ? 'trainer-feedback is-near-miss'
                  : 'trainer-feedback is-incorrect'
            }
            role="status"
          >
            {result.message}
          </p>
        ) : null}
        {answered && result ? (
          <div className="trainer-review-card__answer">
            <p className="trainer-review-card__back">
              Expected answer: <strong>{card.back}</strong>
            </p>
            <p className="trainer-review-card__context">{card.context}</p>
            <button type="submit" className="wiki-button" disabled={busy}>
              Continue
            </button>
          </div>
        ) : (
          <div className="button-row">
            <button type="submit" className="wiki-button" disabled={busy}>
              Check answer
            </button>
          </div>
        )}
      </form>
      <p className="trainer-review-card__keys">
        Case, punctuation and composed/decomposed Unicode are normalized without marking
        near-misses as exact. Accent policy is explicit.
      </p>
    </section>
  )
}

function StartScreen({
  decks,
  countsByDeck,
}: {
  readonly decks: readonly TrainerDeck[]
  readonly countsByDeck: ReadonlyMap<string, TrainerDeckCounts>
}) {
  return (
    <section className="library-section" aria-labelledby="review-start-heading">
      <h2 id="review-start-heading">Choose a deck to review</h2>
      <p className="library-section__hint">
        Review sessions include new cards and cards whose due time has arrived. Suspended cards
        are excluded.
      </p>
      {decks.length === 0 ? (
        <p className="muted-note">No decks yet.</p>
      ) : (
        <ul className="trainer-deck-list">
          {decks.map((deck) => {
            const counts = countsByDeck.get(deck.id) ?? {
              total: 0,
              active: 0,
              suspended: 0,
              newCards: 0,
              due: 0,
              available: 0,
            }
            const params = new URLSearchParams({
              deckId: deck.id,
              mode: 'flashcard',
            })
            return (
              <li className="trainer-deck" key={deck.id}>
                <div className="trainer-deck__body">
                  <h3 className="trainer-deck__name">{deck.name}</h3>
                  <p className="trainer-deck__counts">
                    {counts.due} due · {counts.newCards} new · {counts.total} total
                  </p>
                </div>
                <div className="trainer-deck__actions">
                  <Link
                    className="wiki-button"
                    to={`/learn/review?${params.toString()}`}
                    aria-label={`Start review: ${deck.name}`}
                  >
                    Start review
                  </Link>
                  <Link
                    className="wiki-button wiki-button--quiet"
                    to={`/learn/decks/${encodeURIComponent(deck.id)}`}
                    aria-label={`Open deck: ${deck.name}`}
                  >
                    Open deck
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function ReviewPage() {
  useDocumentTitle('Review session')
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedDeckId = searchParams.get('deckId') ?? ''
  const rawMode = searchParams.get('mode')
  const mode: TrainerMode = isTrainerMode(rawMode) ? rawMode : 'flashcard'
  const speechSupported = useMemo(() => isBrowserSpeechSupported(), [])

  const [startDecks, setStartDecks] = useState<TrainerDeck[]>([])
  const [startCards, setStartCards] = useState<TrainerCard[]>([])
  const [deck, setDeck] = useState<TrainerDeck | null>(null)
  const [loadedCards, setLoadedCards] = useState<TrainerCard[]>([])
  const [dueCards, setDueCards] = useState<TrainerCard[]>([])
  const [queue, setQueue] = useState<TrainerCard[]>([])
  const [index, setIndex] = useState(0)
  const [reviewedRatings, setReviewedRatings] = useState<TrainerRating[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const busyRef = useMemo(() => ({ current: false }), [])
  const modeHintId = useId()

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError('')
    setReviewError('')
    setNotFound(false)
    setDeck(null)
    setLoadedCards([])
    setDueCards([])
    setQueue([])
    setIndex(0)
    setReviewedRatings([])

    if (!selectedDeckId) {
      void (async () => {
        try {
          await ensureDefaultTrainerDeck()
          const [decks, cards] = await Promise.all([
            listTrainerDecks(),
            listTrainerCards(),
          ])
          if (cancelled) return
          setStartDecks(decks)
          setStartCards(cards)
        } catch {
          if (!cancelled) setLoadError('Trainer decks could not be read from this browser.')
        } finally {
          if (!cancelled) setLoading(false)
        }
      })()
      return () => {
        cancelled = true
      }
    }

    void (async () => {
      try {
        if (selectedDeckId === DEFAULT_TRAINER_DECK_ID) {
          await ensureDefaultTrainerDeck()
        }
        const [nextDeck, nextCards] = await Promise.all([
          getTrainerDeck(selectedDeckId),
          listTrainerCards(),
        ])
        if (cancelled) return
        if (!nextDeck) {
          setNotFound(true)
          return
        }
        setDeck(nextDeck)
        setLoadedCards(nextCards)
        const deckOnly = nextCards.filter((card) => card.deckId === nextDeck.id)
        setDueCards(getReviewQueue(deckOnly, Date.now()))
      } catch {
        if (!cancelled) setLoadError('The review session could not be read from this browser.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [selectedDeckId, reloadKey])

  const deckCards = useMemo(
    () => (deck ? loadedCards.filter((card) => card.deckId === deck.id) : []),
    [deck, loadedCards],
  )

  const listeningDeckAvailable = useMemo(
    () =>
      dueCards.some(
        (card) => getListeningCapability(card, { speechSupported }).available,
      ),
    [dueCards, speechSupported],
  )

  useEffect(() => {
    if (!deck) return
    const nextQueue =
      mode === 'listening'
        ? dueCards.filter(
            (card) => getListeningCapability(card, { speechSupported }).available,
          )
        : dueCards
    setQueue(nextQueue)
    setIndex(0)
    setReviewedRatings([])
    setReviewError('')
    setBusy(false)
    busyRef.current = false
  }, [deck, dueCards, mode, speechSupported])

  const selectMode = (nextMode: TrainerMode) => {
    const params = new URLSearchParams(searchParams)
    params.set('mode', nextMode)
    setSearchParams(params, { replace: true })
  }

  const handleReviewed = useCallback(
    async (rating: TrainerRating, correct: boolean) => {
      const current = queue[index]
      if (!current || busyRef.current) return
      busyRef.current = true
      setBusy(true)
      setReviewError('')
      try {
        await reviewTrainerCard(current.id, { rating, mode, correct })
        setReviewedRatings((currentRatings) => [...currentRatings, rating])
        setIndex((currentIndex) => currentIndex + 1)
      } catch (caught) {
        setReviewError(formatError(caught, 'The review could not be saved in this browser.'))
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [index, mode, queue],
  )

  const handleSkip = () => {
    if (busy) return
    setIndex((currentIndex) => currentIndex + 1)
  }

  const currentCard = index < queue.length ? queue[index] : null
  const completed = queue.length > 0 && index >= queue.length
  const startCounts = useMemo(() => {
    const now = Date.now()
    const map = new Map<string, TrainerDeckCounts>()
    for (const startDeck of startDecks) {
      map.set(
        startDeck.id,
        getDeckCounts(
          startCards.filter((card) => card.deckId === startDeck.id),
          now,
        ),
      )
    }
    return map
  }, [startCards, startDecks])

  if (loading) {
    return (
      <article className="wiki-page trainer-page">
        <PageTabs active="learn" />
        <h1 className="page-title">Review session</h1>
        <p className="muted-note" role="status">
          Preparing review session…
        </p>
      </article>
    )
  }

  if (!selectedDeckId) {
    return (
      <article className="wiki-page trainer-page">
        <PageTabs active="learn" />
        <header className="page-header">
          <h1 className="page-title">Review session</h1>
          <p className="page-lede">
            Choose a deck and review mode. Cards are scheduled locally after each answer.
          </p>
        </header>
        {loadError ? (
          <p className="form-error" role="alert">
            {loadError}
          </p>
        ) : null}
        <StartScreen decks={startDecks} countsByDeck={startCounts} />
        <p>
          <Link to="/learn">Back to vocabulary trainer</Link>
        </p>
      </article>
    )
  }

  if (notFound) {
    return (
      <article className="wiki-page trainer-page">
        <PageTabs active="learn" />
        <h1 className="page-title">Deck not found</h1>
        <Notice tone="warning" title="Deck not found">
          <p>
            No trainer deck matches this review link. Return to the trainer to choose an existing
            deck.
          </p>
          <p>
            <Link to="/learn">Back to vocabulary trainer</Link>
          </p>
        </Notice>
      </article>
    )
  }

  if (loadError || !deck) {
    return (
      <article className="wiki-page trainer-page">
        <PageTabs active="learn" />
        <h1 className="page-title">Review session</h1>
        <p className="form-error" role="alert">
          {loadError || 'The trainer deck could not be loaded.'}
        </p>
        <p>
          <Link to="/learn">Back to vocabulary trainer</Link>
        </p>
      </article>
    )
  }

  const listeningDisabled = !listeningDeckAvailable
  const listeningEmpty =
    mode === 'listening' && dueCards.length > 0 && queue.length === 0
  const deckCounts = getDeckCounts(deckCards, Date.now())

  return (
    <article className="wiki-page trainer-page trainer-review-page">
      <PageTabs active="learn" />
      <p className="trainer-breadcrumb">
        <Link to="/learn">← Vocabulary trainer</Link>
        <span aria-hidden="true"> · </span>
        <Link to={`/learn/decks/${encodeURIComponent(deck.id)}`}>Open deck: {deck.name}</Link>
      </p>
      <header className="page-header">
        <h1 className="page-title">Review session</h1>
        <p className="page-lede">
          Deck: <strong>{deck.name}</strong> · {deckCounts.due} due · {deckCounts.newCards} new ·{' '}
          {deckCounts.total} total. Each answer is saved to this browser&apos;s local review
          history.
        </p>
      </header>

      <div className="trainer-mode-picker">
        <div className="trainer-mode-picker__buttons" role="group" aria-label="Review mode">
          {MODES.map((item) => {
            const disabled = item.id === 'listening' && listeningDisabled
            return (
              <button
                key={item.id}
                type="button"
                className={
                  item.id === mode
                    ? 'wiki-button trainer-mode-button is-active'
                    : 'wiki-button trainer-mode-button'
                }
                aria-pressed={item.id === mode}
                aria-describedby={disabled ? modeHintId : undefined}
                disabled={disabled}
                onClick={() => selectMode(item.id)}
              >
                {item.label}
              </button>
            )
          })}
        </div>
        {listeningDisabled ? (
          <p id={modeHintId} className="muted-note">
            Listening review is unavailable until this deck has a due card with retained playable
            audio or this browser supports the labelled speech fallback.
          </p>
        ) : null}
      </div>

      {reviewError ? (
        <p className="form-error" role="alert">
          {reviewError}
        </p>
      ) : null}

      {listeningEmpty ? (
        <Notice tone="warning" title="Listening review unavailable">
          <p>
            None of the due cards in this deck has retained playable audio and this browser does
            not support speech synthesis, so listening review is blocked. Choose another mode
            above.
          </p>
        </Notice>
      ) : completed ? (
        <section className="trainer-complete" aria-labelledby="review-complete-heading">
          <h2 id="review-complete-heading">Review session complete</h2>
          <p>
            You reviewed {reviewedRatings.length}{' '}
            {reviewedRatings.length === 1 ? 'card' : 'cards'} in{' '}
            {modeLabel(mode).toLowerCase()} mode.
          </p>
          <p className="muted-note">
            Ratings in this session: Again{' '}
            {reviewedRatings.filter((rating) => rating === 'again').length}, Hard{' '}
            {reviewedRatings.filter((rating) => rating === 'hard').length}, Good{' '}
            {reviewedRatings.filter((rating) => rating === 'good').length}, Easy{' '}
            {reviewedRatings.filter((rating) => rating === 'easy').length}.
          </p>
          <div className="button-row">
            <Link className="wiki-button" to="/learn">
              Back to vocabulary trainer
            </Link>
            <Link
              className="wiki-button wiki-button--quiet"
              to={`/learn/decks/${encodeURIComponent(deck.id)}`}
            >
              Open deck
            </Link>
            <button
              type="button"
              className="wiki-button wiki-button--quiet"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Check for more due cards
            </button>
          </div>
        </section>
      ) : queue.length === 0 ? (
        <section className="trainer-empty" aria-labelledby="review-empty-heading">
          <h2 id="review-empty-heading">No cards due right now</h2>
          <p>
            There are no new or due active cards in this deck for the selected mode. New cards
            appear immediately; reviewed cards return when their next due time arrives.
          </p>
          <div className="button-row">
            <Link className="wiki-button" to="/learn">
              Back to vocabulary trainer
            </Link>
            <Link
              className="wiki-button wiki-button--quiet"
              to={`/learn/decks/${encodeURIComponent(deck.id)}`}
            >
              Open deck
            </Link>
            <button
              type="button"
              className="wiki-button wiki-button--quiet"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Check again
            </button>
          </div>
        </section>
      ) : currentCard ? (
        <>
          <div className="trainer-review-progress">
            <p className="trainer-review-progress__text">
              Card {index + 1} of {queue.length}
              {isNewCard(currentCard) ? ' · New card' : ' · Due card'}
            </p>
            <progress
              max={queue.length}
              value={index + 1}
              aria-label="Review session progress"
            />
          </div>
          <ReviewCard
            key={`${currentCard.id}-${mode}-${index}-${reloadKey}`}
            card={currentCard}
            pool={loadedCards}
            mode={mode}
            speechSupported={speechSupported}
            busy={busy}
            onReviewed={(rating, correct) => void handleReviewed(rating, correct)}
            onSwitchMode={selectMode}
            onSkip={handleSkip}
          />
        </>
      ) : (
        <p className="muted-note" role="status">
          Loading card…
        </p>
      )}
    </article>
  )
}
