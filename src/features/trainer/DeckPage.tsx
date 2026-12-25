import {
  useCallback,
  useEffect,
  useId,
  useState,
  type FormEvent,
} from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmAction } from '../../components/ConfirmAction'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { getLanguage } from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { isApiError } from '../../lib/api/errors'
import {
  MAX_TRAINER_DECK_NAME_LENGTH,
  deleteTrainerCard,
  ensureDefaultTrainerDeck,
  getTrainerDeck,
  listTrainerCards,
  listTrainerDecks,
  renameTrainerDeck,
  resetTrainerCardProgress,
  setTrainerCardSuspended,
} from '../../lib/db/trainer'
import type { TrainerCard, TrainerDeck } from '../../lib/db/schema'
import { DEFAULT_TRAINER_DECK_ID } from '../../lib/trainer/cards'
import {
  getDeckCounts,
  isCardDue,
  isNewCard,
} from '../../lib/trainer/scheduler'
import { AddSavedCardsPanel } from './AddSavedCardsPanel'

function formatError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

function reviewHref(deckId: string, mode = 'flashcard'): string {
  const params = new URLSearchParams({ deckId, mode })
  return `/learn/review?${params.toString()}`
}

function cardStatusText(card: TrainerCard, now: number): string {
  if (card.suspended) return 'Suspended — excluded from review'
  if (isNewCard(card)) return 'New card — due now'
  if (isCardDue(card, now)) return 'Due now'
  return `Next due ${new Date(card.scheduling.dueAt).toLocaleString()}`
}

export function DeckPage() {
  const { deckId = '' } = useParams()
  const renameId = useId()
  const [title, setTitle] = useState('Deck')
  useDocumentTitle(title)

  const [deck, setDeck] = useState<TrainerDeck | null>(null)
  const [decks, setDecks] = useState<TrainerDeck[]>([])
  const [allCards, setAllCards] = useState<TrainerCard[]>([])
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    if (!deckId) {
      setNotFound(true)
      setLoading(false)
      setTitle('Deck not found')
      return
    }
    try {
      if (deckId === DEFAULT_TRAINER_DECK_ID) await ensureDefaultTrainerDeck()
      const [nextDeck, nextCards, nextDecks] = await Promise.all([
        getTrainerDeck(deckId),
        listTrainerCards(),
        listTrainerDecks(),
      ])
      setAllCards(nextCards)
      setDecks(nextDecks)
      if (!nextDeck) {
        setDeck(null)
        setNotFound(true)
        setTitle('Deck not found')
        setError('')
      } else {
        setDeck(nextDeck)
        setNotFound(false)
        setTitle(nextDeck.name)
        setName(nextDeck.name)
        setError('')
      }
    } catch {
      setNotFound(false)
      setError('The deck could not be read from this browser.')
    } finally {
      setLoading(false)
    }
  }, [deckId])

  useEffect(() => {
    void reload()
  }, [reload])

  const handleRename = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!deck) return
    setStatus('')
    setError('')
    try {
      const updated = await renameTrainerDeck(deck.id, { name })
      setStatus(`Deck renamed to “${updated.name}”.`)
      await reload()
    } catch (caught) {
      setError(formatError(caught, 'The deck could not be renamed.'))
    }
  }

  const handleSuspend = async (card: TrainerCard) => {
    setStatus('')
    setError('')
    try {
      await setTrainerCardSuspended(card.id, !card.suspended)
      setStatus(
        card.suspended
          ? `Resumed card “${card.front}”.`
          : `Suspended card “${card.front}”.`,
      )
      await reload()
    } catch (caught) {
      setError(formatError(caught, 'The card could not be updated.'))
    }
  }

  const handleReset = async (card: TrainerCard) => {
    setStatus('')
    setError('')
    try {
      await resetTrainerCardProgress(card.id)
      setStatus(`Reset progress for “${card.front}”.`)
      await reload()
    } catch (caught) {
      setError(formatError(caught, 'The card progress could not be reset.'))
    }
  }

  if (loading) {
    return (
      <article className="wiki-page trainer-page">
        <PageTabs active="learn" />
        <p className="muted-note" role="status">
          Reading deck…
        </p>
      </article>
    )
  }

  if (notFound || !deck) {
    return (
      <article className="wiki-page trainer-page">
        <PageTabs active="learn" />
        <h1 className="page-title">Deck not found</h1>
        <Notice tone="warning" title="Deck not found">
          <p>
            No trainer deck matches this address. It may have been removed or the link may be
            incorrect. Open the trainer to choose an existing deck.
          </p>
          <p>
            <Link to="/learn">Back to vocabulary trainer</Link>
          </p>
        </Notice>
      </article>
    )
  }

  const deckCards = allCards.filter((card) => card.deckId === deck.id)
  const now = Date.now()
  const counts = getDeckCounts(deckCards, now)

  return (
    <article className="wiki-page trainer-page">
      <PageTabs active="learn" />
      <p className="trainer-breadcrumb">
        <Link to="/learn">← Vocabulary trainer</Link>
      </p>
      <header className="page-header">
        <h1 className="page-title">{deck.name}</h1>
        <p className="page-lede">
          {counts.due} due · {counts.newCards} new · {counts.total} total
          {counts.suspended > 0 ? ` · ${counts.suspended} suspended` : ''}. Cards keep the
          normalized snapshot and any trusted retained audio from the saved word.
        </p>
      </header>

      {status ? (
        <p className="form-status" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="library-section" aria-labelledby="deck-settings-heading">
        <h2 id="deck-settings-heading">Deck settings</h2>
        <div className="trainer-deck-controls">
          <form className="library-inline-form" onSubmit={(event) => void handleRename(event)}>
            <div className="form-field form-field--grow">
              <label htmlFor={renameId}>Deck name</label>
              <input
                id={renameId}
                type="text"
                value={name}
                maxLength={MAX_TRAINER_DECK_NAME_LENGTH}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <button type="submit" className="wiki-button">
              Save deck name
            </button>
          </form>
          <Link
            className="wiki-button"
            to={reviewHref(deck.id)}
            aria-label={`Start review for deck: ${deck.name}`}
          >
            Start review
          </Link>
        </div>
      </section>

      <section className="library-section" aria-labelledby="deck-cards-heading">
        <h2 id="deck-cards-heading">Cards</h2>
        <p className="library-section__hint">
          Suspend a card to keep it out of reviews without deleting it, reset its scheduling to
          new, or delete it permanently after confirmation.
        </p>
        {deckCards.length === 0 ? (
          <p className="muted-note">
            No cards in this deck yet. Add saved words below or open a dictionary entry and choose{' '}
            <strong>Add to trainer</strong>.
          </p>
        ) : (
          <ul className="trainer-card-list">
            {deckCards.map((card) => {
              const sourceLanguage = getLanguage(card.source.pair.source)
              const statusText = cardStatusText(card, now)
              return (
                <li
                  className={`trainer-card-row${card.suspended ? ' is-suspended' : ''}`}
                  key={card.id}
                >
                  <div className="trainer-card-row__body">
                    <h3 className="trainer-card-row__front">
                      <span lang={sourceLanguage?.code} dir={sourceLanguage?.direction}>
                        {card.front}
                      </span>
                      {card.suspended ? (
                        <span className="trainer-card-row__badge">Suspended</span>
                      ) : null}
                    </h3>
                    <p className="trainer-card-row__back">
                      <strong>Answer:</strong> {card.back}
                    </p>
                    <p className="trainer-card-row__context">
                      <strong>Context:</strong> {card.context}
                    </p>
                    <p className="trainer-card-row__meta">
                      Source: {card.source.kind} “{card.source.term}” ·{' '}
                      {card.audio.length > 0
                        ? `${card.audio.length} retained audio ${
                            card.audio.length === 1 ? 'file' : 'files'
                          }`
                        : 'no retained audio'}{' '}
                      · {statusText} · repetitions {card.scheduling.repetitions} · ease{' '}
                      {card.scheduling.easeFactor.toFixed(2)} · lapses {card.scheduling.lapses}
                    </p>
                  </div>
                  <div className="trainer-card-row__actions">
                    <button
                      type="button"
                      className="wiki-button wiki-button--quiet"
                      aria-label={
                        card.suspended
                          ? `Resume card: ${card.front}`
                          : `Suspend card: ${card.front}`
                      }
                      aria-pressed={card.suspended}
                      onClick={() => void handleSuspend(card)}
                    >
                      {card.suspended ? 'Resume' : 'Suspend'}
                    </button>
                    <button
                      type="button"
                      className="wiki-button wiki-button--quiet"
                      aria-label={`Reset progress: ${card.front}`}
                      disabled={isNewCard(card)}
                      onClick={() => void handleReset(card)}
                    >
                      Reset progress
                    </button>
                    <ConfirmAction
                      label="Delete"
                      ariaLabel={`Delete card: ${card.front}`}
                      confirmLabel="Confirm delete"
                      description={`Delete the card “${card.front}” (answer: “${card.back}”) from this deck? Review history stays in statistics. This cannot be undone.`}
                      onConfirm={async () => {
                        await deleteTrainerCard(card.id)
                        setStatus(`Deleted card “${card.front}”.`)
                        await reload()
                      }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <AddSavedCardsPanel
        decks={decks}
        cards={allCards}
        fixedDeckId={deck.id}
        onChanged={reload}
      />
    </article>
  )
}
