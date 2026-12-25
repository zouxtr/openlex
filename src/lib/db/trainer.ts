import { ApiError } from '../api/errors'
import {
  buildTrainerCardDraft,
  buildTrainerCardId,
  DEFAULT_TRAINER_DECK_ID,
  DEFAULT_TRAINER_DECK_NAME,
  normalizeTrainerCardRecord,
} from '../trainer/cards'
import {
  isNewCard,
  resetCardScheduling,
  scheduleReview,
} from '../trainer/scheduler'
import type {
  SavedItemSnapshot,
  TrainerCard,
  TrainerDeck,
  TrainerMode,
  TrainerRating,
  TrainerReviewRecord,
} from './schema'
import {
  localStoreDelete,
  localStoreGet,
  localStoreGetAll,
  localStorePut,
} from './storage'

export const MAX_TRAINER_DECK_NAME_LENGTH = 80
const TRAINER_RATINGS: readonly TrainerRating[] = ['again', 'hard', 'good', 'easy']
const TRAINER_MODES: readonly TrainerMode[] = [
  'flashcard',
  'multiple-choice',
  'typed',
  'listening',
]

function invalidTrainer(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-trainer' })
}

function notFoundTrainer(message: string, code: string): ApiError {
  return new ApiError('not-found', message, { code })
}

function newDeckId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `trainer-deck-${globalThis.crypto.randomUUID()}`
  }
  return `trainer-deck-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function newReviewId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `trainer-review-${globalThis.crypto.randomUUID()}`
  }
  return `trainer-review-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function assertTimestamp(now: number): void {
  if (!Number.isFinite(now) || now < 0) {
    throw invalidTrainer('The trainer timestamp is invalid.')
  }
}

export function normalizeTrainerDeckName(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidTrainer('The deck name must be text.')
  }
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized) throw invalidTrainer('Enter a deck name.')
  if ([...normalized].length > MAX_TRAINER_DECK_NAME_LENGTH) {
    throw invalidTrainer(
      `Deck names must be ${MAX_TRAINER_DECK_NAME_LENGTH} characters or fewer.`,
    )
  }
  return normalized
}

export function normalizeTrainerDeckRecord(input: unknown): TrainerDeck {
  if (typeof input !== 'object' || input === null) {
    throw invalidTrainer('The trainer deck record is missing.')
  }
  const candidate = input as Record<string, unknown>
  const allowed = new Set(['id', 'name', 'createdAt', 'updatedAt'])
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key)) throw invalidTrainer('The trainer deck contains unsupported fields.')
  }
  const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
  if (!id || id.length > 160) throw invalidTrainer('The trainer deck id is invalid.')
  const name = normalizeTrainerDeckName(candidate.name)
  assertTimestamp(candidate.createdAt as number)
  assertTimestamp(candidate.updatedAt as number)
  return {
    id,
    name,
    createdAt: candidate.createdAt as number,
    updatedAt: candidate.updatedAt as number,
  }
}

async function listRawDecks(): Promise<TrainerDeck[]> {
  const records = await localStoreGetAll<unknown>('trainerDecks')
  const decks: TrainerDeck[] = []
  for (const record of records) {
    try {
      decks.push(normalizeTrainerDeckRecord(record))
    } catch {
      // Ignore malformed records rather than trusting arbitrary fields.
    }
  }
  return decks
}

export async function listTrainerDecks(): Promise<TrainerDeck[]> {
  const decks = await listRawDecks()
  return decks.sort((left, right) => {
    if (left.id === DEFAULT_TRAINER_DECK_ID && right.id !== DEFAULT_TRAINER_DECK_ID) {
      return -1
    }
    if (right.id === DEFAULT_TRAINER_DECK_ID && left.id !== DEFAULT_TRAINER_DECK_ID) {
      return 1
    }
    return (
      left.name.localeCompare(right.name) ||
      left.createdAt - right.createdAt ||
      left.id.localeCompare(right.id)
    )
  })
}

export async function getTrainerDeck(id: string): Promise<TrainerDeck | undefined> {
  const stored = await localStoreGet<unknown>('trainerDecks', id)
  if (stored === undefined) return undefined
  try {
    return normalizeTrainerDeckRecord(stored)
  } catch {
    return undefined
  }
}

export async function ensureDefaultTrainerDeck(now = Date.now()): Promise<TrainerDeck> {
  assertTimestamp(now)
  const existing = await getTrainerDeck(DEFAULT_TRAINER_DECK_ID)
  if (existing) return existing
  const deck: TrainerDeck = {
    id: DEFAULT_TRAINER_DECK_ID,
    name: DEFAULT_TRAINER_DECK_NAME,
    createdAt: now,
    updatedAt: now,
  }
  await localStorePut('trainerDecks', deck.id, deck)
  return deck
}

export async function createTrainerDeck(
  input: unknown,
  now = Date.now(),
): Promise<TrainerDeck> {
  assertTimestamp(now)
  if (typeof input !== 'object' || input === null) {
    throw invalidTrainer('The deck is missing.')
  }
  const candidate = input as Record<string, unknown>
  if (Object.keys(candidate).some((key) => key !== 'name')) {
    throw invalidTrainer('The deck contains unsupported fields.')
  }
  const name = normalizeTrainerDeckName(candidate.name)
  const existing = await listRawDecks()
  if (
    existing.some(
      (deck) => deck.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  ) {
    throw invalidTrainer('A deck with that name already exists.')
  }
  let id = newDeckId()
  while (existing.some((deck) => deck.id === id)) id = newDeckId()
  const deck: TrainerDeck = { id, name, createdAt: now, updatedAt: now }
  await localStorePut('trainerDecks', id, deck)
  return deck
}

export async function renameTrainerDeck(
  id: string,
  input: unknown,
  now = Date.now(),
): Promise<TrainerDeck> {
  assertTimestamp(now)
  const existing = await getTrainerDeck(id)
  if (!existing) {
    throw notFoundTrainer('The deck could not be found.', 'trainer-deck-not-found')
  }
  if (typeof input !== 'object' || input === null) {
    throw invalidTrainer('The deck changes are missing.')
  }
  const candidate = input as Record<string, unknown>
  if (Object.keys(candidate).some((key) => key !== 'name')) {
    throw invalidTrainer('The deck changes contain unsupported fields.')
  }
  const name = normalizeTrainerDeckName(candidate.name)
  const existingDecks = await listRawDecks()
  if (
    existingDecks.some(
      (deck) =>
        deck.id !== id &&
        deck.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  ) {
    throw invalidTrainer('A deck with that name already exists.')
  }
  const updated: TrainerDeck = { ...existing, name, updatedAt: now }
  await localStorePut('trainerDecks', id, updated)
  return updated
}

async function ensureDeckForCard(deckId: string, now: number): Promise<void> {
  if (!deckId.trim() || deckId.length > 160) {
    throw invalidTrainer('The trainer deck id is invalid.')
  }
  if (deckId === DEFAULT_TRAINER_DECK_ID) {
    await ensureDefaultTrainerDeck(now)
    return
  }
  const deck = await getTrainerDeck(deckId)
  if (!deck) {
    throw notFoundTrainer('The chosen trainer deck could not be found.', 'trainer-deck-not-found')
  }
}

export async function getTrainerCard(id: string): Promise<TrainerCard | undefined> {
  const stored = await localStoreGet<unknown>('trainerCards', id)
  if (stored === undefined) return undefined
  try {
    return normalizeTrainerCardRecord(stored)
  } catch {
    return undefined
  }
}

export async function getTrainerCardBySnapshot(
  snapshot: SavedItemSnapshot,
): Promise<TrainerCard | undefined> {
  return getTrainerCard(buildTrainerCardId(snapshot))
}

export async function listTrainerCards(deckId?: string): Promise<TrainerCard[]> {
  const records = await localStoreGetAll<unknown>('trainerCards')
  const cards: TrainerCard[] = []
  for (const record of records) {
    try {
      const card = normalizeTrainerCardRecord(record)
      if (deckId === undefined || card.deckId === deckId) cards.push(card)
    } catch {
      // Ignore malformed records rather than trusting arbitrary fields.
    }
  }
  return cards.sort(
    (left, right) =>
      left.createdAt - right.createdAt || left.id.localeCompare(right.id),
  )
}

export interface CreateTrainerCardResult {
  readonly card: TrainerCard
  readonly created: boolean
}

export async function createOrUpdateTrainerCard(
  snapshot: SavedItemSnapshot,
  options: {
    readonly deckId?: string
    readonly audio?: readonly unknown[]
    readonly now?: number
  } = {},
): Promise<CreateTrainerCardResult> {
  const now = options.now ?? Date.now()
  assertTimestamp(now)
  const draft = buildTrainerCardDraft(snapshot, {
    ...(options.deckId ? { deckId: options.deckId } : {}),
    ...(options.audio !== undefined ? { audio: options.audio } : {}),
    now,
  })
  await ensureDeckForCard(draft.deckId, now)
  const existingRaw = await localStoreGet<unknown>('trainerCards', draft.id)
  let existing: TrainerCard | undefined
  if (existingRaw !== undefined) {
    try {
      existing = normalizeTrainerCardRecord(existingRaw)
    } catch {
      existing = undefined
    }
  }
  if (existing) {
    const nextAudio =
      options.audio !== undefined
        ? draft.audio
        : draft.source.audio !== undefined
          ? draft.audio
          : existing.audio.length > 0
            ? existing.audio
            : draft.audio
    const unchanged =
      existing.deckId === draft.deckId &&
      existing.front === draft.front &&
      existing.back === draft.back &&
      existing.context === draft.context &&
      JSON.stringify(existing.audio) === JSON.stringify(nextAudio)
    if (unchanged) return { card: existing, created: false }
    const updated: TrainerCard = {
      ...existing,
      deckId: draft.deckId,
      source: draft.source,
      front: draft.front,
      back: draft.back,
      context: draft.context,
      audio: nextAudio,
      updatedAt: now,
    }
    await localStorePut('trainerCards', updated.id, updated)
    return { card: updated, created: false }
  }
  const card: TrainerCard = {
    ...draft,
    audio: draft.audio,
  }
  await localStorePut('trainerCards', card.id, card)
  return { card, created: true }
}

export async function setTrainerCardSuspended(
  id: string,
  suspended: boolean,
  now = Date.now(),
): Promise<TrainerCard> {
  assertTimestamp(now)
  if (typeof suspended !== 'boolean') {
    throw invalidTrainer('The suspended flag must be true or false.')
  }
  const existing = await getTrainerCard(id)
  if (!existing) {
    throw notFoundTrainer('The trainer card could not be found.', 'trainer-card-not-found')
  }
  const updated: TrainerCard = { ...existing, suspended, updatedAt: now }
  await localStorePut('trainerCards', id, updated)
  return updated
}

export async function deleteTrainerCard(id: string): Promise<boolean> {
  const existing = await getTrainerCard(id)
  if (!existing) return false
  await localStoreDelete('trainerCards', id)
  return true
}

export async function resetTrainerCardProgress(
  id: string,
  now = Date.now(),
): Promise<TrainerCard> {
  assertTimestamp(now)
  const existing = await getTrainerCard(id)
  if (!existing) {
    throw notFoundTrainer('The trainer card could not be found.', 'trainer-card-not-found')
  }
  const updated: TrainerCard = {
    ...existing,
    scheduling: resetCardScheduling(now),
    updatedAt: now,
  }
  await localStorePut('trainerCards', id, updated)
  return updated
}

export interface ReviewTrainerCardInput {
  readonly rating: TrainerRating
  readonly mode: TrainerMode
  readonly correct?: boolean
}

export interface ReviewTrainerCardResult {
  readonly card: TrainerCard
  readonly review: TrainerReviewRecord
}

export async function reviewTrainerCard(
  cardId: string,
  input: ReviewTrainerCardInput,
  now = Date.now(),
): Promise<ReviewTrainerCardResult> {
  assertTimestamp(now)
  if (!input || typeof input !== 'object') {
    throw invalidTrainer('The review result is missing.')
  }
  if (!TRAINER_RATINGS.includes(input.rating)) {
    throw invalidTrainer('The review rating is not supported.')
  }
  if (!TRAINER_MODES.includes(input.mode)) {
    throw invalidTrainer('The review mode is not supported.')
  }
  if (input.correct !== undefined && typeof input.correct !== 'boolean') {
    throw invalidTrainer('The review correctness flag must be true or false.')
  }
  const existing = await getTrainerCard(cardId)
  if (!existing) {
    throw notFoundTrainer('The trainer card could not be found.', 'trainer-card-not-found')
  }
  if (existing.suspended) {
    throw invalidTrainer('Suspended cards cannot be reviewed until they are resumed.')
  }
  const wasNew = isNewCard(existing)
  const scheduling = scheduleReview(existing.scheduling, input.rating, now)
  const updated: TrainerCard = { ...existing, scheduling, updatedAt: now }
  const review: TrainerReviewRecord = {
    id: newReviewId(),
    cardId,
    deckId: existing.deckId,
    mode: input.mode,
    rating: input.rating,
    reviewedAt: now,
    wasNew,
    correct: input.correct ?? input.rating !== 'again',
  }
  await localStorePut('trainerCards', cardId, updated)
  await localStorePut('trainerReviews', review.id, review)
  return { card: updated, review }
}

export function normalizeTrainerReviewRecord(input: unknown): TrainerReviewRecord {
  if (typeof input !== 'object' || input === null) {
    throw invalidTrainer('The trainer review record is missing.')
  }
  const candidate = input as Record<string, unknown>
  const allowed = new Set([
    'id',
    'cardId',
    'deckId',
    'mode',
    'rating',
    'reviewedAt',
    'wasNew',
    'correct',
  ])
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key)) {
      throw invalidTrainer('The trainer review contains unsupported fields.')
    }
  }
  for (const field of ['id', 'cardId', 'deckId'] as const) {
    const value = candidate[field]
    if (typeof value !== 'string' || !value.trim() || value.length > 400) {
      throw invalidTrainer(`The trainer review ${field} is invalid.`)
    }
  }
  if (
    typeof candidate.mode !== 'string' ||
    !TRAINER_MODES.includes(candidate.mode as TrainerMode)
  ) {
    throw invalidTrainer('The trainer review mode is invalid.')
  }
  if (
    typeof candidate.rating !== 'string' ||
    !TRAINER_RATINGS.includes(candidate.rating as TrainerRating)
  ) {
    throw invalidTrainer('The trainer review rating is invalid.')
  }
  assertTimestamp(candidate.reviewedAt as number)
  if (typeof candidate.wasNew !== 'boolean' || typeof candidate.correct !== 'boolean') {
    throw invalidTrainer('The trainer review flags are invalid.')
  }
  return {
    id: candidate.id as string,
    cardId: candidate.cardId as string,
    deckId: candidate.deckId as string,
    mode: candidate.mode as TrainerMode,
    rating: candidate.rating as TrainerRating,
    reviewedAt: candidate.reviewedAt as number,
    wasNew: candidate.wasNew,
    correct: candidate.correct,
  }
}

export async function listTrainerReviews(deckId?: string): Promise<TrainerReviewRecord[]> {
  const records = await localStoreGetAll<unknown>('trainerReviews')
  const reviews: TrainerReviewRecord[] = []
  for (const record of records) {
    try {
      const review = normalizeTrainerReviewRecord(record)
      if (deckId === undefined || review.deckId === deckId) reviews.push(review)
    } catch {
      // Ignore malformed records rather than trusting arbitrary fields.
    }
  }
  return reviews.sort(
    (left, right) =>
      left.reviewedAt - right.reviewedAt || left.id.localeCompare(right.id),
  )
}

export async function getTrainerReviewCount(): Promise<number> {
  return (await listTrainerReviews()).length
}
