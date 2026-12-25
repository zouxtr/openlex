import { isLanguageCode, isLanguagePair } from '../../data/languages'
import { ApiError } from '../api/errors'
import { normalizeAudioReferences } from '../trainer/audio'
import type {
  SavedItemKind,
  SavedItemSnapshot,
  TrainerAudioReference,
} from './schema'

const SAVED_ITEM_KINDS: readonly SavedItemKind[] = ['sense', 'example', 'phrase']

function invalidSavedItem(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-saved-item' })
}

function cleanRequiredText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeLabels(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const unique = new Set<string>()
  for (const item of value) {
    const cleaned = cleanRequiredText(item)
    if (cleaned) unique.add(cleaned)
  }
  return [...unique]
}

function isSafeSourceUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function normalizeSavedItemSnapshot(input: unknown): SavedItemSnapshot {
  if (typeof input !== 'object' || input === null) {
    throw invalidSavedItem('The saved item is missing.')
  }
  const candidate = input as Record<string, unknown>
  const kind = candidate.kind
  const language = candidate.language
  const pair = candidate.pair
  const term = cleanRequiredText(candidate.term)
  const text = cleanRequiredText(candidate.text)
  const sourceUrl = cleanRequiredText(candidate.sourceUrl)

  if (
    typeof kind !== 'string' ||
    !SAVED_ITEM_KINDS.includes(kind as SavedItemKind) ||
    !isLanguageCode(language) ||
    !isLanguagePair(pair) ||
    !term ||
    !text ||
    !sourceUrl ||
    !isSafeSourceUrl(sourceUrl)
  ) {
    throw invalidSavedItem('The saved item snapshot is incomplete or invalid.')
  }

  const partOfSpeech = cleanRequiredText(candidate.partOfSpeech)
  const senseId = cleanRequiredText(candidate.senseId)
  const translation = cleanRequiredText(candidate.translation)
  const labels = normalizeLabels(candidate.labels)
  const audio: TrainerAudioReference[] = normalizeAudioReferences(
    candidate.audio,
    invalidSavedItem,
  )

  return {
    kind: kind as SavedItemKind,
    term,
    language,
    pair: { source: pair.source, target: pair.target },
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(senseId ? { senseId } : {}),
    text,
    ...(translation ? { translation } : {}),
    labels,
    ...(audio.length > 0 ? { audio } : {}),
    sourceUrl,
  }
}

export function buildSavedItemId(snapshot: SavedItemSnapshot): string {
  return JSON.stringify([
    snapshot.kind,
    snapshot.language,
    snapshot.pair.source,
    snapshot.pair.target,
    snapshot.term,
    snapshot.partOfSpeech ?? '',
    snapshot.senseId ?? '',
    snapshot.text,
    snapshot.translation ?? '',
  ])
}
