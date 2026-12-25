import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/errors'
import { buildTrainerCardDraft, buildTrainerCardId } from '../trainer/cards'
import { isNewCard, DAY_MS } from '../trainer/scheduler'
import {
  closeOpenLexDatabase,
  deleteOpenLexDatabase,
} from './database'
import { resetMemoryStorage } from './memoryStorage'
import {
  addItemToTrainer,
  buildSavedItemId,
  getSavedItem,
  listSavedItems,
  normalizeSavedItemSnapshot,
  saveItemLocally,
} from './savedItems'
import type { SavedItemSnapshot } from './schema'
import {
  createOrUpdateTrainerCard,
  createTrainerDeck,
  deleteTrainerCard,
  ensureDefaultTrainerDeck,
  getTrainerCard,
  getTrainerCardBySnapshot,
  getTrainerDeck,
  listTrainerCards,
  listTrainerDecks,
  listTrainerReviews,
  renameTrainerDeck,
  resetTrainerCardProgress,
  reviewTrainerCard,
  setTrainerCardSuspended,
} from './trainer'

const AUDIO = [
  {
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/De-Haus.ogg',
    mimeType: 'audio/ogg',
    title: 'De-Haus.ogg',
    provider: 'Wikimedia Commons',
  },
]

const SENSE: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1',
  text: 'house; building',
  translation: 'house',
  labels: ['architecture'],
  audio: AUDIO,
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

const EXAMPLE: SavedItemSnapshot = {
  kind: 'example',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1-example-1',
  text: 'Das Haus ist groß.',
  translation: 'The house is big.',
  labels: [],
  audio: AUDIO,
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

const PHRASE: SavedItemSnapshot = {
  kind: 'phrase',
  term: 'Hello.',
  language: 'en',
  pair: { source: 'en', target: 'de' },
  text: 'Hello.',
  translation: 'Hallo.',
  labels: ['phrasebook', 'greetings'],
  sourceUrl: 'https://github.com/zouxtr/openlex',
}

describe('trainer card normalization', () => {
  it('normalizes front, back, context and trusted audio for senses, examples and phrases', () => {
    const sense = buildTrainerCardDraft(SENSE, {
      deckId: 'deck-travel',
      now: 1_000,
    })
    expect(sense).toMatchObject({
      deckId: 'deck-travel',
      front: 'Haus',
      back: 'house',
      context: 'Noun · house; building · architecture',
      audio: AUDIO,
      suspended: false,
      createdAt: 1_000,
    })
    expect(sense.scheduling).toMatchObject({
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: 1_000,
      lapses: 0,
    })

    const example = buildTrainerCardDraft(
      { ...EXAMPLE, term: '  Haus  ', text: '  Das   Haus ist groß. ' },
      { now: 2_000 },
    )
    expect(example.front).toBe('Das Haus ist groß.')
    expect(example.back).toBe('The house is big.')
    expect(example.context).toBe('Haus · Noun')
    expect(example.deckId).toBe('trainer-default-deck')
    expect(example.audio).toEqual(AUDIO)

    const phrase = buildTrainerCardDraft(PHRASE, { now: 3_000 })
    expect(phrase.front).toBe('Hello.')
    expect(phrase.back).toBe('Hallo.')
    expect(phrase.context).toBe('phrasebook, greetings')
    expect(phrase.audio).toEqual([])
  })

  it('derives a stable id from the normalized snapshot regardless of labels or source URL', () => {
    const first = buildTrainerCardId(SENSE)
    const second = buildTrainerCardId({
      ...SENSE,
      labels: ['different'],
      sourceUrl: 'https://de.wiktionary.org/wiki/Haus',
      audio: [],
    })
    expect(first).toBe(second)
    expect(first).toMatch(/^trainer-card-[0-9a-f]{16}$/)
    expect(buildTrainerCardId(EXAMPLE)).not.toBe(first)
  })

  it('rejects untrusted audio URLs and malformed snapshots', () => {
    expect(() =>
      normalizeSavedItemSnapshot({
        ...SENSE,
        audio: [{ url: 'https://example.test/audio.mp3' }],
      }),
    ).toThrow(ApiError)
    expect(() =>
      buildTrainerCardDraft({ ...SENSE, text: '' }),
    ).toThrow(ApiError)
  })
})

describe('trainer repositories', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resetMemoryStorage()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
    resetMemoryStorage()
  })

  it('creates, lists, renames and validates decks without case-insensitive duplicates', async () => {
    const defaultDeck = await ensureDefaultTrainerDeck(1_000)
    await expect(ensureDefaultTrainerDeck(2_000)).resolves.toEqual(defaultDeck)
    expect(defaultDeck).toMatchObject({
      id: 'trainer-default-deck',
      name: 'Default deck',
    })

    const travel = await createTrainerDeck({ name: '  Travel   phrases ' }, 2_000)
    expect(travel.name).toBe('Travel phrases')
    await expect(
      createTrainerDeck({ name: 'travel PHRASES' }, 3_000),
    ).rejects.toMatchObject({ kind: 'invalid-request' })
    await expect(createTrainerDeck({ name: '   ' }, 3_000)).rejects.toBeInstanceOf(
      ApiError,
    )
    await expect(
      createTrainerDeck({ name: 'x'.repeat(81) }, 3_000),
    ).rejects.toBeInstanceOf(ApiError)

    const study = await createTrainerDeck({ name: 'Study' }, 4_000)
    await expect(
      renameTrainerDeck(travel.id, { name: 'study' }, 5_000),
    ).rejects.toMatchObject({ kind: 'invalid-request' })
    const renamed = await renameTrainerDeck(travel.id, { name: 'Journey' }, 5_000)
    expect(renamed).toMatchObject({ id: travel.id, name: 'Journey', updatedAt: 5_000 })
    await expect(getTrainerDeck(travel.id)).resolves.toEqual(renamed)
    await expect(
      renameTrainerDeck('missing', { name: 'Nope' }, 5_000),
    ).rejects.toMatchObject({ kind: 'not-found' })

    const decks = await listTrainerDecks()
    expect(decks.map((deck) => deck.name)).toEqual(['Default deck', 'Journey', 'Study'])
    expect(decks[0]!.id).toBe('trainer-default-deck')
    expect(study.id).not.toBe(travel.id)
  })

  it('creates cards in a chosen or default deck with retained audio and updates idempotently', async () => {
    const deck = await createTrainerDeck({ name: 'Chosen' }, 1_000)
    const first = await createOrUpdateTrainerCard(SENSE, {
      deckId: deck.id,
      now: 2_000,
    })
    expect(first.created).toBe(true)
    expect(first.card).toMatchObject({
      id: buildTrainerCardId(SENSE),
      deckId: deck.id,
      front: 'Haus',
      back: 'house',
      audio: AUDIO,
      suspended: false,
    })

    const second = await createOrUpdateTrainerCard(SENSE, {
      deckId: deck.id,
      now: 3_000,
    })
    expect(second.created).toBe(false)
    expect(second.card).toEqual(first.card)
    expect(await listTrainerCards()).toHaveLength(1)

    const moved = await createOrUpdateTrainerCard(SENSE, {
      deckId: 'trainer-default-deck',
      now: 4_000,
    })
    expect(moved.created).toBe(false)
    expect(moved.card.id).toBe(first.card.id)
    expect(moved.card.deckId).toBe('trainer-default-deck')
    expect(moved.card.audio).toEqual(AUDIO)
    expect(await getTrainerCardBySnapshot(SENSE)).toEqual(moved.card)
    expect(await listTrainerCards(deck.id)).toEqual([])
    expect(await listTrainerCards('trainer-default-deck')).toHaveLength(1)
    expect(await getTrainerDeck('trainer-default-deck')).toBeDefined()

    const example = await createOrUpdateTrainerCard(EXAMPLE, { now: 5_000 })
    expect(example.created).toBe(true)
    expect(example.card.front).toBe('Das Haus ist groß.')
    expect(example.card.back).toBe('The house is big.')
    const phrase = await createOrUpdateTrainerCard(PHRASE, { now: 6_000 })
    expect(phrase.card).toMatchObject({
      front: 'Hello.',
      back: 'Hallo.',
      audio: [],
    })
  })

  it('preserves existing audio when a later snapshot omits it, and accepts explicit audio updates', async () => {
    const first = await createOrUpdateTrainerCard(SENSE, { now: 1_000 })
    const withoutSnapshotAudio = normalizeSavedItemSnapshot({
      ...SENSE,
      audio: undefined,
    })
    const second = await createOrUpdateTrainerCard(withoutSnapshotAudio, {
      now: 2_000,
    })
    expect(second.card.audio).toEqual(AUDIO)

    const extraAudio = {
      url: 'https://commons.wikimedia.org/wiki/File:De-Haus2.ogg',
      mimeType: 'audio/ogg',
      title: 'De-Haus2.ogg',
    }
    const third = await createOrUpdateTrainerCard(withoutSnapshotAudio, {
      audio: [extraAudio],
      now: 3_000,
    })
    expect(third.card.audio).toEqual([extraAudio])
    expect(third.card.createdAt).toBe(first.card.createdAt)
    expect(third.card.updatedAt).toBe(3_000)
  })

  it('rejects cards for missing decks and invalid cards', async () => {
    await expect(
      createOrUpdateTrainerCard(SENSE, { deckId: 'missing-deck' }),
    ).rejects.toMatchObject({ kind: 'not-found' })
    await expect(
      createOrUpdateTrainerCard({ ...SENSE, sourceUrl: 'javascript:alert(1)' }),
    ).rejects.toBeInstanceOf(ApiError)
    expect(await listTrainerCards()).toEqual([])
  })

  it('suspends, resumes, resets and deletes cards while keeping review history', async () => {
    const created = await createOrUpdateTrainerCard(SENSE, { now: 1_000 })
    const reviewed = await reviewTrainerCard(
      created.card.id,
      { rating: 'good', mode: 'flashcard', correct: true },
      2_000,
    )
    expect(isNewCard(reviewed.card)).toBe(false)
    expect(reviewed.card.scheduling.intervalDays).toBe(1)
    expect(reviewed.card.scheduling.dueAt).toBe(2_000 + DAY_MS)

    const suspended = await setTrainerCardSuspended(created.card.id, true, 3_000)
    expect(suspended.suspended).toBe(true)
    await expect(
      reviewTrainerCard(created.card.id, { rating: 'good', mode: 'flashcard' }, 4_000),
    ).rejects.toMatchObject({ kind: 'invalid-request' })
    const resumed = await setTrainerCardSuspended(created.card.id, false, 5_000)
    expect(resumed.suspended).toBe(false)

    const reset = await resetTrainerCardProgress(created.card.id, 6_000)
    expect(isNewCard(reset)).toBe(true)
    expect(reset.scheduling).toMatchObject({
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: 6_000,
      lapses: 0,
    })
    expect(await listTrainerReviews()).toHaveLength(1)

    await expect(deleteTrainerCard(created.card.id)).resolves.toBe(true)
    await expect(deleteTrainerCard(created.card.id)).resolves.toBe(false)
    expect(await getTrainerCard(created.card.id)).toBeUndefined()
    expect(await listTrainerReviews()).toHaveLength(1)
  })

  it('records reviews with scheduling outcomes, lapses and mode metadata', async () => {
    const deck = await createTrainerDeck({ name: 'Reviews' }, 1_000)
    const created = await createOrUpdateTrainerCard(SENSE, {
      deckId: deck.id,
      now: 1_000,
    })
    const first = await reviewTrainerCard(
      created.card.id,
      { rating: 'good', mode: 'typed', correct: true },
      2_000,
    )
    expect(first.review).toMatchObject({
      cardId: created.card.id,
      deckId: deck.id,
      mode: 'typed',
      rating: 'good',
      reviewedAt: 2_000,
      wasNew: true,
      correct: true,
    })
    const again = await reviewTrainerCard(
      created.card.id,
      { rating: 'again', mode: 'multiple-choice', correct: false },
      3_000,
    )
    expect(again.review.wasNew).toBe(false)
    expect(again.card.scheduling.lapses).toBe(1)
    expect(again.card.scheduling.lastRating).toBe('again')
    const all = await listTrainerReviews()
    expect(all.map((entry) => entry.rating)).toEqual(['good', 'again'])
    expect(await listTrainerReviews(deck.id)).toHaveLength(2)
    expect(await listTrainerReviews('other-deck')).toEqual([])

    await expect(
      reviewTrainerCard(created.card.id, { rating: 'bad' as never, mode: 'flashcard' }),
    ).rejects.toMatchObject({ kind: 'invalid-request' })
    await expect(
      reviewTrainerCard(created.card.id, { rating: 'good', mode: 'bad' as never }),
    ).rejects.toMatchObject({ kind: 'invalid-request' })
    await expect(
      reviewTrainerCard('missing', { rating: 'good', mode: 'flashcard' }),
    ).rejects.toMatchObject({ kind: 'not-found' })
  })

  it('adds saved items to the trainer without duplicate cards or duplicated saved rows', async () => {
    const saved = await saveItemLocally(SENSE, 1_000)
    expect(saved.record.destinations).toEqual(['library', 'trainer'])
    expect(await listTrainerCards()).toEqual([])

    const first = await addItemToTrainer(SENSE, 2_000)
    expect(first.record.id).toBe(buildSavedItemId(SENSE))
    const cardsAfterFirst = await listTrainerCards()
    expect(cardsAfterFirst).toHaveLength(1)
    expect(cardsAfterFirst[0]!.deckId).toBe('trainer-default-deck')
    expect(cardsAfterFirst[0]!.audio).toEqual(AUDIO)

    await addItemToTrainer(SENSE, 3_000)
    await createOrUpdateTrainerCard(SENSE, { now: 4_000 })
    expect(await listTrainerCards()).toHaveLength(1)
    expect(await listSavedItems()).toHaveLength(1)
    expect((await getSavedItem(saved.record.id))?.destinations).toEqual([
      'library',
      'trainer',
    ])

    const phrase = await addItemToTrainer(PHRASE, 5_000)
    expect(phrase.record.destinations).toEqual(['trainer'])
    expect(await listTrainerCards()).toHaveLength(2)
    expect(await listSavedItems()).toHaveLength(2)
  })

  it('degrades to in-memory storage for trainer operations when IndexedDB is unavailable', async () => {
    await deleteOpenLexDatabase()
    vi.stubGlobal('indexedDB', undefined)
    resetMemoryStorage()

    const deck = await ensureDefaultTrainerDeck(1_000)
    expect(deck.name).toBe('Default deck')
    const created = await createOrUpdateTrainerCard(SENSE, { now: 2_000 })
    expect(created.created).toBe(true)
    expect(await listTrainerCards()).toHaveLength(1)
    const reviewed = await reviewTrainerCard(
      created.card.id,
      { rating: 'easy', mode: 'listening', correct: true },
      3_000,
    )
    expect(reviewed.card.scheduling.intervalDays).toBe(4)
    expect(await listTrainerDecks()).toHaveLength(1)
    expect(await listTrainerReviews()).toHaveLength(1)
  })
})
