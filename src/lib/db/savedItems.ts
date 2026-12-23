import { isLanguageCode, isLanguagePair } from '../../data/languages'
import { ApiError } from '../api/errors'
import { getOpenLexDatabase } from './database'
import type {
  SavedItemDestination,
  SavedItemKind,
  SavedItemRecord,
  SavedItemSnapshot,
} from './schema'

export interface SaveResult {
  readonly record: SavedItemRecord
  readonly created: boolean
}

const SAVED_ITEM_DESTINATIONS: readonly SavedItemDestination[] = ['library', 'trainer']
const SAVED_ITEM_KINDS: readonly SavedItemKind[] = ['sense', 'example', 'phrase']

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

export function normalizeSavedItemSnapshot(input: unknown): SavedItemSnapshot {
  if (typeof input !== 'object' || input === null) {
    throw new ApiError('invalid-request', 'The saved item is missing.', {
      code: 'invalid-saved-item',
    })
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
    !sourceUrl
  ) {
    throw new ApiError('invalid-request', 'The saved item snapshot is incomplete or invalid.', {
      code: 'invalid-saved-item',
    })
  }

  const partOfSpeech = cleanRequiredText(candidate.partOfSpeech)
  const senseId = cleanRequiredText(candidate.senseId)
  const translation = cleanRequiredText(candidate.translation)
  const labels = normalizeLabels(candidate.labels)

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

export async function saveItemLocally(input: unknown, now = Date.now()): Promise<SaveResult> {
  const snapshot = normalizeSavedItemSnapshot(input)
  const id = buildSavedItemId(snapshot)
  const database = await getOpenLexDatabase()
  const transaction = database.transaction('savedItems', 'readwrite')
  const existing = await transaction.store.get(id)
  if (existing) {
    const mergedDestinations = SAVED_ITEM_DESTINATIONS.filter(
      (destination) =>
        existing.destinations.includes(destination) ||
        SAVED_ITEM_DESTINATIONS.includes(destination),
    )
    if (mergedDestinations.length === existing.destinations.length) {
      await transaction.done
      return { record: existing, created: false }
    }
    const updated: SavedItemRecord = {
      ...existing,
      destinations: mergedDestinations,
      updatedAt: now,
    }
    await transaction.store.put(updated, id)
    await transaction.done
    return { record: updated, created: false }
  }
  const record: SavedItemRecord = {
    ...snapshot,
    id,
    destinations: SAVED_ITEM_DESTINATIONS,
    createdAt: now,
    updatedAt: now,
  }
  await transaction.store.put(record, id)
  await transaction.done
  return { record, created: true }
}

export async function addItemToTrainer(input: unknown, now = Date.now()): Promise<SaveResult> {
  const snapshot = normalizeSavedItemSnapshot(input)
  const id = buildSavedItemId(snapshot)
  const database = await getOpenLexDatabase()
  const transaction = database.transaction('savedItems', 'readwrite')
  const existing = await transaction.store.get(id)
  if (existing) {
    if (existing.destinations.includes('trainer')) {
      await transaction.done
      return { record: existing, created: false }
    }
    const updated: SavedItemRecord = {
      ...existing,
      destinations: SAVED_ITEM_DESTINATIONS.filter(
        (destination) => destination === 'trainer' || existing.destinations.includes(destination),
      ),
      updatedAt: now,
    }
    await transaction.store.put(updated, id)
    await transaction.done
    return { record: updated, created: false }
  }
  const record: SavedItemRecord = {
    ...snapshot,
    id,
    destinations: ['trainer'],
    createdAt: now,
    updatedAt: now,
  }
  await transaction.store.put(record, id)
  await transaction.done
  return { record, created: true }
}

export async function getSavedItem(id: string): Promise<SavedItemRecord | undefined> {
  const database = await getOpenLexDatabase()
  return database.get('savedItems', id)
}

export async function listSavedItems(): Promise<SavedItemRecord[]> {
  const database = await getOpenLexDatabase()
  const records = await database.getAll('savedItems')
  return records.sort(
    (left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id),
  )
}

export async function getSavedItemCount(): Promise<number> {
  const database = await getOpenLexDatabase()
  return database.count('savedItems')
}
