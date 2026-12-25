import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getLanguage } from '../../data/languages'
import { isApiError } from '../../lib/api/errors'
import { listSavedItems } from '../../lib/db/savedItems'
import { createOrUpdateTrainerCard } from '../../lib/db/trainer'
import type {
  SavedItemKind,
  SavedItemRecord,
  TrainerCard,
  TrainerDeck,
} from '../../lib/db/schema'
import {
  DEFAULT_TRAINER_DECK_ID,
  buildTrainerCardId,
} from '../../lib/trainer/cards'

const KIND_LABELS: Record<SavedItemKind, string> = {
  sense: 'Sense',
  example: 'Example',
  phrase: 'Phrase',
}

function describeItem(item: SavedItemRecord): string {
  const snippet = item.text.length > 64 ? `${item.text.slice(0, 61)}…` : item.text
  return `${KIND_LABELS[item.kind].toLowerCase()} “${snippet}”`
}

function formatError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

export interface AddSavedCardsPanelProps {
  readonly decks: readonly TrainerDeck[]
  readonly cards: readonly TrainerCard[]
  readonly fixedDeckId?: string
  readonly headingLevel?: 2 | 3
  readonly onChanged: () => Promise<void>
}

export function AddSavedCardsPanel({
  decks,
  cards,
  fixedDeckId,
  headingLevel = 2,
  onChanged,
}: AddSavedCardsPanelProps) {
  const selectId = useId()
  const headingId = useId()
  const [items, setItems] = useState<SavedItemRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedDeckId, setSelectedDeckId] = useState(
    fixedDeckId ?? DEFAULT_TRAINER_DECK_ID,
  )
  const [busyId, setBusyId] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const loadItems = useCallback(async () => {
    try {
      const saved = await listSavedItems()
      setItems(saved)
      setError('')
    } catch {
      setError('Saved words could not be read from this browser.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  useEffect(() => {
    if (fixedDeckId) {
      setSelectedDeckId(fixedDeckId)
      return
    }
    if (decks.length === 0) return
    if (!decks.some((deck) => deck.id === selectedDeckId)) {
      const fallback =
        decks.find((deck) => deck.id === DEFAULT_TRAINER_DECK_ID) ?? decks[0]
      if (fallback) setSelectedDeckId(fallback.id)
    }
  }, [decks, fixedDeckId, selectedDeckId])

  const cardById = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  )
  const targetDeckId = fixedDeckId ?? selectedDeckId
  const targetDeck = decks.find((deck) => deck.id === targetDeckId)
  const targetDeckName = targetDeck?.name ?? 'the selected deck'
  const HeadingTag = headingLevel === 2 ? 'h2' : 'h3'

  const handleAdd = async (item: SavedItemRecord) => {
    if (busyId) return
    setBusyId(item.id)
    setStatus('')
    setError('')
    try {
      const before = cardById.get(buildTrainerCardId(item))
      const result = await createOrUpdateTrainerCard(item, {
        deckId: targetDeckId,
      })
      if (result.created) {
        setStatus(`Added ${describeItem(item)} to “${targetDeckName}”.`)
      } else if (before?.deckId === targetDeckId) {
        setStatus(`Card for ${describeItem(item)} is already in “${targetDeckName}”.`)
      } else {
        setStatus(`Moved ${describeItem(item)} to “${targetDeckName}”.`)
      }
      await onChanged()
    } catch (caught) {
      setError(
        formatError(caught, 'The saved word could not be added to the trainer.'),
      )
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="library-section trainer-add-cards" aria-labelledby={headingId}>
      <HeadingTag id={headingId}>
        {fixedDeckId ? 'Add saved words to this deck' : 'Add saved words to the trainer'}
      </HeadingTag>
      <p className="library-section__hint">
        Turn saved dictionary senses, examples and phrases into cards. Each card copies the
        normalized front, back, context and any trusted retained audio. Adding the same snapshot
        again updates the existing card instead of creating a duplicate.
      </p>

      {!fixedDeckId ? (
        <div className="library-inline-form">
          <div className="form-field form-field--grow">
            <label htmlFor={selectId}>Deck for new cards</label>
            <select
              id={selectId}
              value={selectedDeckId}
              onChange={(event) => setSelectedDeckId(event.target.value)}
            >
              {decks.map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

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

      {loading ? (
        <p className="muted-note" role="status">
          Reading saved words…
        </p>
      ) : items.length === 0 ? (
        <p className="muted-note">
          No saved words yet. Save a dictionary sense, example or phrase from the{' '}
          <Link to="/translate">dictionary</Link> or add a{' '}
          <Link to="/phrasebook">phrasebook</Link> phrase, then return here.
        </p>
      ) : (
        <ul className="trainer-saved-list">
          {items.map((item) => {
            const card = cardById.get(buildTrainerCardId(item))
            const inTargetDeck = card?.deckId === targetDeckId
            const currentDeck = card
              ? decks.find((deck) => deck.id === card.deckId)?.name ?? card.deckId
              : ''
            const sourceLanguage = getLanguage(item.language)
            const visibleLabel =
              busyId === item.id
                ? 'Saving card…'
                : inTargetDeck
                  ? 'In this deck'
                  : card
                    ? 'Move to deck'
                    : 'Add to deck'
            const accessibleLabel = `${visibleLabel}: ${describeItem(item)}`
            const detailId = `trainer-saved-detail-${item.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80)}`
            return (
              <li className="trainer-saved-item" key={item.id}>
                <div className="trainer-saved-item__body">
                  <p className="trainer-saved-item__title">
                    <span
                      lang={sourceLanguage?.code}
                      dir={sourceLanguage?.direction}
                    >
                      {item.term}
                    </span>{' '}
                    <span className="saved-item__kind">{KIND_LABELS[item.kind]}</span>
                  </p>
                  <p className="trainer-saved-item__text" id={detailId}>
                    {item.text}
                    {item.translation ? (
                      <>
                        {' '}
                        <span aria-hidden="true">→</span>{' '}
                        <span>{item.translation}</span>
                      </>
                    ) : null}
                  </p>
                  <p className="trainer-saved-item__meta">
                    {card ? (
                      <>
                        Trainer card in <strong>{currentDeck}</strong>
                        {card.audio.length > 0 ? (
                          <>
                            {' '}
                            · {card.audio.length}{' '}
                            {card.audio.length === 1 ? 'retained audio file' : 'retained audio files'}
                          </>
                        ) : (
                          ' · no retained audio'
                        )}
                      </>
                    ) : (
                      'Not in the trainer yet'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="wiki-button"
                  aria-label={accessibleLabel}
                  aria-describedby={detailId}
                  disabled={busyId === item.id || inTargetDeck}
                  onClick={() => void handleAdd(item)}
                >
                  {visibleLabel}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
