import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { PageTabs } from '../../components/PageTabs'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { isApiError } from '../../lib/api/errors'
import {
  createTrainerDeck,
  ensureDefaultTrainerDeck,
  listTrainerCards,
  listTrainerDecks,
  listTrainerReviews,
} from '../../lib/db/trainer'
import type { TrainerCard, TrainerDeck, TrainerReviewRecord } from '../../lib/db/schema'
import { getDeckCounts } from '../../lib/trainer/scheduler'
import { computeTrainerStats } from '../../lib/trainer/statistics'
import { AddSavedCardsPanel } from './AddSavedCardsPanel'

function formatError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

function deckReviewHref(deckId: string, mode = 'flashcard'): string {
  const params = new URLSearchParams({ deckId, mode })
  return `/learn/review?${params.toString()}`
}

export function TrainerPage() {
  useDocumentTitle('Vocabulary trainer')
  const { preferences } = usePreferences()
  const newDeckId = useId()
  const [decks, setDecks] = useState<TrainerDeck[]>([])
  const [cards, setCards] = useState<TrainerCard[]>([])
  const [reviews, setReviews] = useState<TrainerReviewRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [newDeckName, setNewDeckName] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      await ensureDefaultTrainerDeck()
      const [nextDecks, nextCards, nextReviews] = await Promise.all([
        listTrainerDecks(),
        listTrainerCards(),
        listTrainerReviews(),
      ])
      setDecks(nextDecks)
      setCards(nextCards)
      setReviews(nextReviews)
      setError('')
    } catch {
      setError('The vocabulary trainer could not be read from this browser.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const handleCreateDeck = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatus('')
    setError('')
    try {
      const deck = await createTrainerDeck({ name: newDeckName })
      setNewDeckName('')
      setStatus(`Deck “${deck.name}” created.`)
      await reload()
    } catch (caught) {
      setError(formatError(caught, 'The deck could not be created.'))
    }
  }

  const now = Date.now()
  const stats = computeTrainerStats(reviews, now, preferences.dailyGoal)

  return (
    <article className="wiki-page trainer-page">
      <PageTabs active="learn" />
      <header className="page-header">
        <h1 className="page-title">Vocabulary trainer</h1>
        <p className="page-lede">
          Review saved senses, examples and phrases with spaced repetition. Decks, cards and review
          history stay in this browser through IndexedDB; there is no account, sync or server-side
          recovery.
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

      <section className="library-section trainer-stats" aria-labelledby="trainer-stats-heading">
        <h2 id="trainer-stats-heading">Daily goal and review statistics</h2>
        <p className="library-section__hint">
          Statistics are calculated from review records stored in this browser, so they remain
          consistent after a reload. Daily goal: {stats.dailyGoal} reviews.
        </p>
        <dl className="trainer-stats__grid" aria-label="Trainer statistics">
          <div>
            <dt>Reviews today</dt>
            <dd>
              {stats.reviewsToday} / {stats.dailyGoal}
            </dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd>
              {stats.streakDays} {stats.streakDays === 1 ? 'day' : 'days'}
            </dd>
          </div>
          <div>
            <dt>Total reviews</dt>
            <dd>{stats.totalReviews}</dd>
          </div>
          <div>
            <dt>Recall accuracy</dt>
            <dd>{stats.accuracyPercent}%</dd>
          </div>
        </dl>
        <div className="trainer-progress">
          <progress
            max={100}
            value={stats.goalPercent}
            aria-label="Daily review goal progress"
          />
          <p className="muted-note">
            {stats.goalMet
              ? 'Daily goal met.'
              : `${stats.goalRemaining} ${
                  stats.goalRemaining === 1 ? 'review' : 'reviews'
                } remaining today.`}{' '}
            Ratings: Again {stats.again}, Hard {stats.hard}, Good {stats.good}, Easy{' '}
            {stats.easy}.
          </p>
        </div>
      </section>

      <section className="library-section trainer-decks" aria-labelledby="trainer-decks-heading">
        <h2 id="trainer-decks-heading">Decks</h2>
        <p className="library-section__hint">
          Due and new counts are calculated from each card&apos;s scheduling state. Suspended cards
          stay in the deck but are excluded from review until resumed.
        </p>
        <form className="library-inline-form" onSubmit={(event) => void handleCreateDeck(event)}>
          <div className="form-field form-field--grow">
            <label htmlFor={newDeckId}>New deck name</label>
            <input
              id={newDeckId}
              type="text"
              value={newDeckName}
              maxLength={80}
              placeholder="e.g. Travel, Chapter 1"
              onChange={(event) => setNewDeckName(event.target.value)}
            />
          </div>
          <button type="submit" className="wiki-button">
            Create deck
          </button>
        </form>

        {loading ? (
          <p className="muted-note" role="status">
            Reading trainer decks…
          </p>
        ) : decks.length === 0 ? (
          <p className="muted-note">No decks yet.</p>
        ) : (
          <ul className="trainer-deck-list">
            {decks.map((deck) => {
              const deckCards = cards.filter((card) => card.deckId === deck.id)
              const counts = getDeckCounts(deckCards, now)
              return (
                <li className="trainer-deck" key={deck.id}>
                  <div className="trainer-deck__body">
                    <h3 className="trainer-deck__name">{deck.name}</h3>
                    <p className="trainer-deck__counts">
                      <span>{counts.due} due</span>
                      <span aria-hidden="true"> · </span>
                      <span>{counts.newCards} new</span>
                      <span aria-hidden="true"> · </span>
                      <span>{counts.total} total</span>
                      {counts.suspended > 0 ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{counts.suspended} suspended</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="trainer-deck__actions">
                    <Link
                      className="wiki-button"
                      to={`/learn/decks/${encodeURIComponent(deck.id)}`}
                      aria-label={`Open deck: ${deck.name}`}
                    >
                      Open deck
                    </Link>
                    <Link
                      className="wiki-button wiki-button--quiet"
                      to={deckReviewHref(deck.id)}
                      aria-label={`Review deck: ${deck.name}`}
                    >
                      Review deck
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <AddSavedCardsPanel decks={decks} cards={cards} onChanged={reload} />
    </article>
  )
}
