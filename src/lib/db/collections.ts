import { ApiError } from '../api/errors'
import {
  localStoreDelete,
  localStoreGet,
  localStoreGetAll,
  localStorePut,
} from './storage'
import { removeCollectionFromSavedItems } from './savedItems'
import type { SavedCollection } from './schema'

export const MAX_COLLECTION_NAME_LENGTH = 80

function invalidCollection(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-collection' })
}

export function normalizeCollectionName(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidCollection('The collection name must be text.')
  }
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    throw invalidCollection('Enter a collection name.')
  }
  if ([...normalized].length > MAX_COLLECTION_NAME_LENGTH) {
    throw invalidCollection(
      `Collection names must be ${MAX_COLLECTION_NAME_LENGTH} characters or fewer.`,
    )
  }
  return normalized
}

export function normalizeCollectionRecord(input: unknown): SavedCollection {
  if (typeof input !== 'object' || input === null) {
    throw invalidCollection('The collection record is missing.')
  }
  const candidate = input as Record<string, unknown>
  const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
  if (!id || [...id].length > 120) {
    throw invalidCollection('The collection id is invalid.')
  }
  if (
    typeof candidate.createdAt !== 'number' ||
    !Number.isFinite(candidate.createdAt) ||
    candidate.createdAt < 0 ||
    typeof candidate.updatedAt !== 'number' ||
    !Number.isFinite(candidate.updatedAt) ||
    candidate.updatedAt < 0
  ) {
    throw invalidCollection('The collection timestamps are invalid.')
  }
  return {
    id,
    name: normalizeCollectionName(candidate.name),
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  }
}

function newCollectionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `collection-${globalThis.crypto.randomUUID()}`
  }
  return `collection-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

async function listRawCollections(): Promise<SavedCollection[]> {
  const records = await localStoreGetAll<unknown>('collections')
  const collections: SavedCollection[] = []
  for (const record of records) {
    try {
      collections.push(normalizeCollectionRecord(record))
    } catch {
      // Ignore malformed legacy records rather than trusting arbitrary fields.
    }
  }
  return collections
}

export async function listCollections(): Promise<SavedCollection[]> {
  const collections = await listRawCollections()
  return collections.sort(
    (left, right) =>
      left.name.localeCompare(right.name) ||
      left.createdAt - right.createdAt ||
      left.id.localeCompare(right.id),
  )
}

export async function getCollection(id: string): Promise<SavedCollection | undefined> {
  const stored = await localStoreGet<unknown>('collections', id)
  if (stored === undefined) return undefined
  try {
    return normalizeCollectionRecord(stored)
  } catch {
    return undefined
  }
}

export async function createCollection(
  input: unknown,
  now = Date.now(),
): Promise<SavedCollection> {
  if (typeof input !== 'object' || input === null) {
    throw invalidCollection('The collection is missing.')
  }
  const candidate = input as Record<string, unknown>
  if (Object.keys(candidate).some((key) => key !== 'name')) {
    throw invalidCollection('The collection contains unsupported fields.')
  }
  if (!Number.isFinite(now) || now < 0) {
    throw invalidCollection('The collection timestamp is invalid.')
  }
  const name = normalizeCollectionName(candidate.name)
  const existing = await listRawCollections()
  if (existing.some((collection) => collection.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw invalidCollection('A collection with that name already exists.')
  }
  let id = newCollectionId()
  while (existing.some((collection) => collection.id === id)) id = newCollectionId()
  const record: SavedCollection = { id, name, createdAt: now, updatedAt: now }
  await localStorePut('collections', id, record)
  return record
}

export async function renameCollection(
  id: string,
  input: unknown,
  now = Date.now(),
): Promise<SavedCollection> {
  const existing = await getCollection(id)
  if (!existing) {
    throw new ApiError('not-found', 'The collection could not be found.', {
      code: 'collection-not-found',
    })
  }
  if (typeof input !== 'object' || input === null) {
    throw invalidCollection('The collection changes are missing.')
  }
  const candidate = input as Record<string, unknown>
  if (Object.keys(candidate).some((key) => key !== 'name')) {
    throw invalidCollection('The collection changes contain unsupported fields.')
  }
  if (!Number.isFinite(now) || now < 0) {
    throw invalidCollection('The collection timestamp is invalid.')
  }
  const name = normalizeCollectionName(candidate.name)
  const collections = await listRawCollections()
  if (
    collections.some(
      (collection) =>
        collection.id !== id &&
        collection.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  ) {
    throw invalidCollection('A collection with that name already exists.')
  }
  const updated: SavedCollection = { ...existing, name, updatedAt: now }
  await localStorePut('collections', id, updated)
  return updated
}

export async function deleteCollection(id: string, now = Date.now()): Promise<boolean> {
  const existing = await getCollection(id)
  if (!existing) return false
  await localStoreDelete('collections', id)
  await removeCollectionFromSavedItems(id, now)
  return true
}
