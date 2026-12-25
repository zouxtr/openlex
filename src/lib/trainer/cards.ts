import { isLanguagePair } from '../../data/languages'
import { ApiError } from '../api/errors'
import { normalizeSavedItemSnapshot } from '../db/savedItems'
import type {
  SavedItemSnapshot,
  TrainerAudioReference,
  TrainerCard,
  TrainerRating,
  TrainerScheduling,
} from '../db/schema'
import { isTrustedWikimediaMediaUrl } from '../lexical/sanitize'
import { createInitialScheduling } from './scheduler'

export const MAX_TRAINER_TEXT_LENGTH = 100000
export const MAX_TRAINER_CONTEXT_LENGTH = 4000
export const DEFAULT_TRAINER_DECK_ID = 'trainer-default-deck'
export const DEFAULT_TRAINER_DECK_NAME = 'Default deck'
const RATINGS: readonly TrainerRating[] = ['again', 'hard', 'good', 'easy']

function invalidCard(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-trainer-card' })
}

function cleanText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') throw invalidCard(`The trainer card ${label} must be text.`)
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned) throw invalidCard(`The trainer card ${label} is required.`)
  if ([...cleaned].length > max) {
    throw invalidCard(`The trainer card ${label} is too long.`)
  }
  return cleaned
}

function normalizeAudioReference(input: unknown): TrainerAudioReference {
  if (typeof input !== 'object' || input === null) {
    throw invalidCard('The trainer audio reference is missing.')
  }
  const candidate = input as Record<string, unknown>
  const allowed = new Set(['url', 'mimeType', 'title', 'provider'])
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key)) {
      throw invalidCard('The trainer audio reference contains unsupported fields.')
    }
  }
  if (typeof candidate.url !== 'string' || !isTrustedWikimediaMediaUrl(candidate.url)) {
    throw invalidCard('Trainer audio must use a trusted Wikimedia HTTPS URL.')
  }
  const url = new URL(candidate.url).href
  const audio: { url: string; mimeType?: string; title?: string; provider?: string } = {
    url,
  }
  for (const field of ['mimeType', 'title', 'provider'] as const) {
    const value = candidate[field]
    if (value === undefined) continue
    if (typeof value !== 'string' || !value.trim()) {
      throw invalidCard(`The trainer audio ${field} is invalid.`)
    }
    audio[field] = value.trim().slice(0, 200)
  }
  return audio
}

export function normalizeTrainerAudio(input: unknown = []): TrainerAudioReference[] {
  if (!Array.isArray(input)) {
    throw invalidCard('The trainer audio list must be an array.')
  }
  if (input.length > 16) throw invalidCard('A trainer card can keep at most 16 audio files.')
  const seen = new Set<string>()
  const audio: TrainerAudioReference[] = []
  for (const item of input) {
    const normalized = normalizeAudioReference(item)
    const key = `${normalized.url}|${normalized.mimeType ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    audio.push(normalized)
  }
  return audio
}

export function buildTrainerCardId(snapshotInput: unknown): string {
  const snapshot = normalizeSavedItemSnapshot(snapshotInput)
  const canonical = JSON.stringify([
    snapshot.kind,
    snapshot.term,
    snapshot.language,
    snapshot.pair.source,
    snapshot.pair.target,
    snapshot.partOfSpeech ?? '',
    snapshot.senseId ?? '',
    snapshot.text,
    snapshot.translation ?? '',
  ])
  let hash = 0xcbf29ce484222325n
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= BigInt(canonical.charCodeAt(index))
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return `trainer-card-${hash.toString(16).padStart(16, '0')}`
}

export interface DerivedCardFields {
  readonly front: string
  readonly back: string
  readonly context: string
}

export function deriveTrainerCardFields(input: unknown): DerivedCardFields {
  const snapshot = normalizeSavedItemSnapshot(input)
  const labels = snapshot.labels.length > 0 ? snapshot.labels.join(', ') : ''
  if (snapshot.kind === 'sense') {
    const front = cleanText(snapshot.term, 'front', MAX_TRAINER_TEXT_LENGTH)
    const back = cleanText(
      snapshot.translation || snapshot.text,
      'back',
      MAX_TRAINER_TEXT_LENGTH,
    )
    const contextParts = [
      snapshot.partOfSpeech ?? '',
      snapshot.text && snapshot.text !== back ? snapshot.text : '',
      labels,
    ].filter(Boolean)
    return {
      front,
      back,
      context: cleanText(
        contextParts.join(' · ') || snapshot.term,
        'context',
        MAX_TRAINER_CONTEXT_LENGTH,
      ),
    }
  }
  const front = cleanText(snapshot.text, 'front', MAX_TRAINER_TEXT_LENGTH)
  const back = cleanText(
    snapshot.translation || snapshot.term,
    'back',
    MAX_TRAINER_TEXT_LENGTH,
  )
  const contextParts = [
    snapshot.term !== snapshot.text ? snapshot.term : '',
    snapshot.partOfSpeech ?? '',
    labels,
  ].filter(Boolean)
  return {
    front,
    back,
    context: cleanText(
      contextParts.join(' · ') || snapshot.kind,
      'context',
      MAX_TRAINER_CONTEXT_LENGTH,
    ),
  }
}

export function normalizeTrainerScheduling(input: unknown): TrainerScheduling {
  if (typeof input !== 'object' || input === null) {
    throw invalidCard('The trainer scheduling state is missing.')
  }
  const candidate = input as Record<string, unknown>
  const allowed = new Set([
    'repetitions',
    'intervalDays',
    'easeFactor',
    'dueAt',
    'lapses',
    'lastReviewedAt',
    'lastRating',
  ])
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key)) {
      throw invalidCard('The trainer scheduling state contains unsupported fields.')
    }
  }
  const { repetitions, intervalDays, easeFactor, dueAt, lapses } = candidate
  const lastReviewedAt = candidate.lastReviewedAt
  const lastRating = candidate.lastRating
  if (!Number.isInteger(repetitions) || (repetitions as number) < 0) {
    throw invalidCard('The trainer repetition count is invalid.')
  }
  if (!Number.isInteger(intervalDays) || (intervalDays as number) < 0) {
    throw invalidCard('The trainer interval is invalid.')
  }
  if (
    typeof easeFactor !== 'number' ||
    !Number.isFinite(easeFactor) ||
    easeFactor < 1.3 ||
    easeFactor > 3
  ) {
    throw invalidCard('The trainer ease factor is invalid.')
  }
  if (typeof dueAt !== 'number' || !Number.isFinite(dueAt) || dueAt < 0) {
    throw invalidCard('The trainer due date is invalid.')
  }
  if (!Number.isInteger(lapses) || (lapses as number) < 0) {
    throw invalidCard('The trainer lapse count is invalid.')
  }
  if (
    lastReviewedAt !== undefined &&
    (typeof lastReviewedAt !== 'number' ||
      !Number.isFinite(lastReviewedAt) ||
      lastReviewedAt < 0)
  ) {
    throw invalidCard('The trainer last-review timestamp is invalid.')
  }
  if (
    lastRating !== undefined &&
    (typeof lastRating !== 'string' ||
      !RATINGS.includes(lastRating as TrainerRating))
  ) {
    throw invalidCard('The trainer last rating is invalid.')
  }
  return {
    repetitions: repetitions as number,
    intervalDays: intervalDays as number,
    easeFactor,
    dueAt,
    lapses: lapses as number,
    ...(lastReviewedAt !== undefined ? { lastReviewedAt } : {}),
    ...(lastRating !== undefined ? { lastRating: lastRating as TrainerRating } : {}),
  }
}

export function normalizeTrainerCardRecord(input: unknown): TrainerCard {
  if (typeof input !== 'object' || input === null) {
    throw invalidCard('The trainer card is missing.')
  }
  const candidate = input as Record<string, unknown>
  const allowed = new Set([
    'id',
    'deckId',
    'source',
    'front',
    'back',
    'context',
    'audio',
    'suspended',
    'createdAt',
    'updatedAt',
    'scheduling',
  ])
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key)) {
      throw invalidCard('The trainer card contains unsupported fields.')
    }
  }
  const source = normalizeSavedItemSnapshot(candidate.source)
  const id = candidate.id
  if (typeof id !== 'string' || id !== buildTrainerCardId(source)) {
    throw invalidCard('The trainer card id does not match its normalized source snapshot.')
  }
  const deckId = candidate.deckId
  if (typeof deckId !== 'string' || !deckId.trim() || deckId.length > 160) {
    throw invalidCard('The trainer card deck is invalid.')
  }
  const front = cleanText(candidate.front, 'front', MAX_TRAINER_TEXT_LENGTH)
  const back = cleanText(candidate.back, 'back', MAX_TRAINER_TEXT_LENGTH)
  const context = cleanText(candidate.context, 'context', MAX_TRAINER_CONTEXT_LENGTH)
  const audio = normalizeTrainerAudio(candidate.audio)
  if (typeof candidate.suspended !== 'boolean') {
    throw invalidCard('The trainer card suspended flag is invalid.')
  }
  for (const [field, value] of [
    ['createdAt', candidate.createdAt],
    ['updatedAt', candidate.updatedAt],
  ] as const) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw invalidCard(`The trainer card ${field} is invalid.`)
    }
  }
  return {
    id,
    deckId: deckId.trim(),
    source,
    front,
    back,
    context,
    audio,
    suspended: candidate.suspended,
    createdAt: candidate.createdAt as number,
    updatedAt: candidate.updatedAt as number,
    scheduling: normalizeTrainerScheduling(candidate.scheduling),
  }
}

export interface TrainerCardDraft {
  readonly id: string
  readonly deckId: string
  readonly source: SavedItemSnapshot
  readonly front: string
  readonly back: string
  readonly context: string
  readonly audio: readonly TrainerAudioReference[]
  readonly suspended: boolean
  readonly createdAt: number
  readonly updatedAt: number
  readonly scheduling: TrainerScheduling
}

export function buildTrainerCardDraft(
  snapshotInput: unknown,
  options: {
    readonly deckId?: string
    readonly audio?: unknown
    readonly now?: number
  } = {},
): TrainerCardDraft {
  const source = normalizeSavedItemSnapshot(snapshotInput)
  const now = options.now ?? Date.now()
  if (!Number.isFinite(now) || now < 0) throw invalidCard('The trainer timestamp is invalid.')
  const deckId = options.deckId ?? DEFAULT_TRAINER_DECK_ID
  if (typeof deckId !== 'string' || !deckId.trim() || deckId.length > 160) {
    throw invalidCard('The trainer deck id is invalid.')
  }
  const derived = deriveTrainerCardFields(source)
  return {
    id: buildTrainerCardId(source),
    deckId: deckId.trim(),
    source,
    ...derived,
    audio: normalizeTrainerAudio(options.audio ?? source.audio ?? []),
    suspended: false,
    createdAt: now,
    updatedAt: now,
    scheduling: createInitialScheduling(now),
  }
}

export function isValidTrainerPair(pair: unknown): boolean {
  return isLanguagePair(pair)
}
