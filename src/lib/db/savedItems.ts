import { isLanguageCode, isLanguagePair } from '../../data/languages'
import { ApiError } from '../api/errors'
import {
  localStoreDelete,
  localStoreEntries,
  localStoreGet,
  localStoreGetAll,
  localStorePut,
} from './storage'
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

export interface SavedItemChanges {
  readonly favorite?: boolean
  readonly tags?: readonly string[]
  readonly note?: string
  readonly collectionId?: string
}

export interface SavedItemFilters {
  readonly query?: string
  readonly kind?: SavedItemKind | 'all'
  readonly favoriteOnly?: boolean
  readonly collectionId?: string
  readonly tag?: string
}

export const MAX_NOTE_LENGTH = 2000
const MAX_TAGS = 24
const MAX_TAG_LENGTH = 48
const MAX_COLLECTION_ID_LENGTH = 120

const SAVED_ITEM_DESTINATIONS: readonly SavedItemDestination[] = ['library', 'trainer']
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

export function normalizeSavedItemTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw invalidSavedItem('Saved item tags must be a list.')
  }
  if (value.length > MAX_TAGS) {
    throw invalidSavedItem(`A saved item can have at most ${MAX_TAGS} tags.`)
  }
  const seen = new Set<string>()
  const tags: string[] = []
  for (const raw of value) {
    if (typeof raw !== 'string') throw invalidSavedItem('Each saved item tag must be text.')
    const tag = raw.trim()
    if (!tag) continue
    if ([...tag].length > MAX_TAG_LENGTH) {
      throw invalidSavedItem(
        `Saved item tags must be ${MAX_TAG_LENGTH} characters or fewer.`,
      )
    }
    const key = tag.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

export function normalizeSavedItemNote(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidSavedItem('The saved item note must be text.')
  }
  const note = value.trim()
  if ([...note].length > MAX_NOTE_LENGTH) {
    throw invalidSavedItem(
      `The saved item note must be ${MAX_NOTE_LENGTH} characters or fewer.`,
    )
  }
  return note
}

export function normalizeSavedItemCollectionId(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidSavedItem('The saved item collection must be a collection id.')
  }
  const collectionId = value.trim()
  if ([...collectionId].length > MAX_COLLECTION_ID_LENGTH) {
    throw invalidSavedItem('The saved item collection id is too long.')
  }
  return collectionId
}

function normalizeDestinations(value: unknown): SavedItemDestination[] {
  if (!Array.isArray(value)) return ['library']
  const destinations = SAVED_ITEM_DESTINATIONS.filter((destination) =>
    value.includes(destination),
  )
  return destinations.length > 0 ? destinations : ['library']
}

function normalizeTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : fallback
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

export function normalizeSavedItemRecord(input: unknown): SavedItemRecord {
  const snapshot = normalizeSavedItemSnapshot(input)
  if (typeof input !== 'object' || input === null) {
    throw invalidSavedItem('The saved item record is missing.')
  }
  const candidate = input as Record<string, unknown>
  const expectedId = buildSavedItemId(snapshot)
  if (candidate.id !== expectedId) {
    throw invalidSavedItem('The saved item id does not match its normalized snapshot.')
  }
  const createdAt = normalizeTimestamp(candidate.createdAt, 0)
  const updatedAt = normalizeTimestamp(candidate.updatedAt, createdAt)
  return {
    ...snapshot,
    id: expectedId,
    destinations: normalizeDestinations(candidate.destinations),
    favorite: candidate.favorite === true,
    tags:
      candidate.tags === undefined
        ? []
        : normalizeSavedItemTags(candidate.tags),
    note:
      candidate.note === undefined ? '' : normalizeSavedItemNote(candidate.note),
    collectionId:
      candidate.collectionId === undefined
        ? ''
        : normalizeSavedItemCollectionId(candidate.collectionId),
    createdAt,
    updatedAt,
  }
}

function readNormalizedRecord(record: unknown): SavedItemRecord | null {
  try {
    return normalizeSavedItemRecord(record)
  } catch {
    return null
  }
}

export async function saveItemLocally(input: unknown, now = Date.now()): Promise<SaveResult> {
  const snapshot = normalizeSavedItemSnapshot(input)
  const id = buildSavedItemId(snapshot)
  const existingRaw = await localStoreGet<unknown>('savedItems', id)
  if (existingRaw !== undefined) {
    const existing = readNormalizedRecord(existingRaw)
    if (existing && existing.destinations.length === SAVED_ITEM_DESTINATIONS.length) {
      return { record: existing, created: false }
    }
    const record: SavedItemRecord = {
      ...(existing ?? {
        ...snapshot,
        id,
        favorite: false,
        tags: [],
        note: '',
        collectionId: '',
        createdAt: normalizeTimestamp(
          (existingRaw as { createdAt?: unknown } | null)?.createdAt,
          now,
        ),
      }),
      destinations: ['library', 'trainer'],
      updatedAt: now,
    }
    await localStorePut('savedItems', id, record)
    return { record, created: false }
  }
  const record: SavedItemRecord = {
    ...snapshot,
    id,
    destinations: ['library', 'trainer'],
    favorite: false,
    tags: [],
    note: '',
    collectionId: '',
    createdAt: now,
    updatedAt: now,
  }
  await localStorePut('savedItems', id, record)
  return { record, created: true }
}

export async function addItemToTrainer(input: unknown, now = Date.now()): Promise<SaveResult> {
  const snapshot = normalizeSavedItemSnapshot(input)
  const id = buildSavedItemId(snapshot)
  const existingRaw = await localStoreGet<unknown>('savedItems', id)
  if (existingRaw !== undefined) {
    const existing = readNormalizedRecord(existingRaw)
    if (existing?.destinations.includes('trainer')) {
      return { record: existing, created: false }
    }
    const record: SavedItemRecord = {
      ...(existing ?? {
        ...snapshot,
        id,
        favorite: false,
        tags: [],
        note: '',
        collectionId: '',
        createdAt: normalizeTimestamp(
          (existingRaw as { createdAt?: unknown } | null)?.createdAt,
          now,
        ),
      }),
      destinations: ['library', 'trainer'],
      updatedAt: now,
    }
    await localStorePut('savedItems', id, record)
    return { record, created: false }
  }
  const record: SavedItemRecord = {
    ...snapshot,
    id,
    destinations: ['trainer'],
    favorite: false,
    tags: [],
    note: '',
    collectionId: '',
    createdAt: now,
    updatedAt: now,
  }
  await localStorePut('savedItems', id, record)
  return { record, created: true }
}

export async function getSavedItem(id: string): Promise<SavedItemRecord | undefined> {
  const stored = await localStoreGet<unknown>('savedItems', id)
  if (stored === undefined) return undefined
  return readNormalizedRecord(stored) ?? undefined
}

export async function listSavedItems(): Promise<SavedItemRecord[]> {
  const records = await localStoreGetAll<unknown>('savedItems')
  const normalized: SavedItemRecord[] = []
  for (const record of records) {
    const item = readNormalizedRecord(record)
    if (item) normalized.push(item)
  }
  return normalized.sort(
    (left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id),
  )
}

export async function updateSavedItem(
  id: string,
  changes: SavedItemChanges,
  now = Date.now(),
): Promise<SavedItemRecord> {
  if (typeof changes !== 'object' || changes === null) {
    throw invalidSavedItem('The saved item changes are missing.')
  }
  const existing = await getSavedItem(id)
  if (!existing) {
    throw new ApiError('not-found', 'The saved item could not be found.', {
      code: 'saved-item-not-found',
    })
  }
  if (typeof changes !== 'object' || changes === null) {
    throw invalidSavedItem('The saved item changes are missing.')
  }
  const allowedKeys = new Set(['favorite', 'tags', 'note', 'collectionId'])
  for (const key of Object.keys(changes)) {
    if (!allowedKeys.has(key)) {
      throw invalidSavedItem('The saved item changes contain unsupported fields.')
    }
  }
  if (changes.favorite !== undefined && typeof changes.favorite !== 'boolean') {
    throw invalidSavedItem('The favorite flag must be true or false.')
  }
  if (!Number.isFinite(now) || now < 0) {
    throw invalidSavedItem('The saved item timestamp is invalid.')
  }
  const updated: SavedItemRecord = {
    ...existing,
    ...(changes.favorite !== undefined ? { favorite: changes.favorite } : {}),
    ...(changes.tags !== undefined
      ? { tags: normalizeSavedItemTags(changes.tags) }
      : {}),
    ...(changes.note !== undefined
      ? { note: normalizeSavedItemNote(changes.note) }
      : {}),
    ...(changes.collectionId !== undefined
      ? { collectionId: normalizeSavedItemCollectionId(changes.collectionId) }
      : {}),
    updatedAt: now,
  }
  await localStorePut('savedItems', id, updated)
  return updated
}

export async function deleteSavedItem(id: string): Promise<boolean> {
  const existing = await localStoreGet<unknown>('savedItems', id)
  if (existing === undefined) return false
  await localStoreDelete('savedItems', id)
  return true
}

export async function removeCollectionFromSavedItems(
  collectionId: string,
  now = Date.now(),
): Promise<number> {
  const entries = await localStoreEntries<unknown>('savedItems')
  let changed = 0
  for (const { key, value } of entries) {
    const record = readNormalizedRecord(value)
    if (!record || record.collectionId !== collectionId) continue
    await localStorePut('savedItems', key, {
      ...record,
      collectionId: '',
      updatedAt: now,
    })
    changed += 1
  }
  return changed
}

export async function getSavedItemCount(): Promise<number> {
  const records = await listSavedItems()
  return records.length
}

export function filterSavedItems(
  records: readonly SavedItemRecord[],
  filters: SavedItemFilters,
): SavedItemRecord[] {
  const query = filters.query?.trim().toLocaleLowerCase() ?? ''
  const tag = filters.tag?.trim().toLocaleLowerCase() ?? ''
  return records.filter((item) => {
    if (filters.kind && filters.kind !== 'all' && item.kind !== filters.kind) {
      return false
    }
    if (filters.favoriteOnly && !item.favorite) return false
    if (filters.collectionId && item.collectionId !== filters.collectionId) return false
    if (tag && !item.tags.some((itemTag) => itemTag.toLocaleLowerCase() === tag)) {
      return false
    }
    if (!query) return true
    const haystack = [
      item.term,
      item.text,
      item.translation ?? '',
      item.partOfSpeech ?? '',
      item.note,
      ...item.tags,
      ...item.labels,
    ]
      .join(' ')
      .toLocaleLowerCase()
    return haystack.includes(query)
  })
}
