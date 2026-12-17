import { APP_RELEASE } from '../../app/release'
import {
  getOpenLexDatabase,
} from './database'
import {
  ApiError,
} from '../api/errors'
import type {
  ApiCacheRecord,
  CacheCategory,
} from './schema'

export const CACHE_SCHEMA_VERSION = APP_RELEASE
export const CACHE_MAX_ENTRIES = 500

const DAY_MS = 24 * 60 * 60 * 1000

export const DEFAULT_CACHE_TTL_MS: Readonly<Record<CacheCategory, number>> = {
  entry: 7 * DAY_MS,
  suggestions: DAY_MS,
  translation: 30 * DAY_MS,
  conjugation: 7 * DAY_MS,
  nearby: DAY_MS,
}

export interface ApiCacheKeyParts {
  readonly provider: string
  readonly category: CacheCategory
  readonly sourceLanguage?: string
  readonly targetLanguage?: string
  readonly input: string
}

export interface CacheReadOptions {
  readonly now?: number
}

export interface CacheWriteOptions extends CacheReadOptions {
  readonly ttlMs?: number
  readonly maxEntries?: number
}

export interface CacheClearFilter {
  readonly provider?: string
  readonly category?: CacheCategory
}

const FORBIDDEN_VALUE_KEYS = /^(?:raw|page)?html$|^wikitext$/i
const HTML_LIKE_VALUE = /<(?:!--|\/?[a-zA-Z][^>]*>)/

export function buildApiCacheKey(parts: ApiCacheKeyParts): string {
  return JSON.stringify([
    CACHE_SCHEMA_VERSION,
    parts.provider,
    parts.category,
    parts.sourceLanguage ?? null,
    parts.targetLanguage ?? null,
    parts.input,
  ])
}

function assertCacheableValue(value: unknown, seen = new Set<object>()): void {
  if (value === null || typeof value === 'boolean') return
  if (typeof value === 'string') {
    if (HTML_LIKE_VALUE.test(value)) {
      throw new ApiError(
        'invalid-request',
        'API cache payloads must not contain raw HTML.',
      )
    }
    return
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new ApiError(
        'invalid-request',
        'API cache payloads must contain only finite numbers.',
      )
    }
    return
  }
  if (typeof value !== 'object') {
    throw new ApiError(
      'invalid-request',
      'API cache payloads must contain only JSON-compatible values.',
    )
  }
  if (seen.has(value)) {
    throw new ApiError('invalid-request', 'API cache payloads must not be cyclic.')
  }
  seen.add(value)
  if (Array.isArray(value)) {
    for (const item of value) assertCacheableValue(item, seen)
    seen.delete(value)
    return
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) {
    throw new ApiError(
      'invalid-request',
      'API cache payloads must contain plain objects.',
    )
  }
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_VALUE_KEYS.test(key)) {
      throw new ApiError(
        'invalid-request',
        'API cache payloads must not store raw HTML or wikitext fields.',
      )
    }
    assertCacheableValue(child, seen)
  }
  seen.delete(value)
}

export async function getCachedResponse<T>(
  parts: ApiCacheKeyParts,
  options: CacheReadOptions = {},
): Promise<T | null> {
  const database = await getOpenLexDatabase()
  const key = buildApiCacheKey(parts)
  const record: ApiCacheRecord | undefined = await database.get('apiCache', key)
  if (!record) return null
  const now = options.now ?? Date.now()
  if (record.schemaVersion !== CACHE_SCHEMA_VERSION || record.expiresAt <= now) {
    await database.delete('apiCache', key)
    return null
  }
  return record.value as T
}

export async function putCachedResponse(
  parts: ApiCacheKeyParts,
  value: unknown,
  options: CacheWriteOptions = {},
): Promise<void> {
  const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS[parts.category]
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new ApiError('invalid-request', 'Cache TTL must be a positive duration.')
  }
  assertCacheableValue(value)

  const now = options.now ?? Date.now()
  const maxEntries = Math.max(1, options.maxEntries ?? CACHE_MAX_ENTRIES)
  const key = buildApiCacheKey(parts)
  const record: ApiCacheRecord = {
    provider: parts.provider,
    category: parts.category,
    sourceLanguage: parts.sourceLanguage,
    targetLanguage: parts.targetLanguage,
    input: parts.input,
    value,
    createdAt: now,
    expiresAt: now + ttlMs,
    schemaVersion: CACHE_SCHEMA_VERSION,
  }

  const database = await getOpenLexDatabase()
  const transaction = database.transaction('apiCache', 'readwrite')
  await transaction.store.put(record, key)

  let expiredCursor = await transaction.store
    .index('by-expires')
    .openCursor(IDBKeyRange.upperBound(now))
  while (expiredCursor) {
    await expiredCursor.delete()
    expiredCursor = await expiredCursor.continue()
  }

  let count = await transaction.store.count()
  if (count > maxEntries) {
    let oldestCursor = await transaction.store.index('by-created').openCursor()
    while (oldestCursor && count > maxEntries) {
      await oldestCursor.delete()
      count -= 1
      oldestCursor = await oldestCursor.continue()
    }
  }
  await transaction.done
}

export async function pruneExpiredApiCache(now = Date.now()): Promise<number> {
  const database = await getOpenLexDatabase()
  const transaction = database.transaction('apiCache', 'readwrite')
  let deleted = 0
  let cursor = await transaction.store
    .index('by-expires')
    .openCursor(IDBKeyRange.upperBound(now))
  while (cursor) {
    await cursor.delete()
    deleted += 1
    cursor = await cursor.continue()
  }
  await transaction.done
  return deleted
}

export async function clearApiCache(filter: CacheClearFilter = {}): Promise<number> {
  const database = await getOpenLexDatabase()
  const hasFilter = filter.provider !== undefined || filter.category !== undefined
  if (!hasFilter) {
    const transaction = database.transaction('apiCache', 'readwrite')
    const count = await transaction.store.count()
    await transaction.store.clear()
    await transaction.done
    return count
  }

  const transaction = database.transaction('apiCache', 'readwrite')
  let deleted = 0
  let cursor = await transaction.store.openCursor()
  while (cursor) {
    const record = cursor.value
    const matches =
      (filter.provider === undefined || record.provider === filter.provider) &&
      (filter.category === undefined || record.category === filter.category)
    if (matches) {
      await cursor.delete()
      deleted += 1
    }
    cursor = await cursor.continue()
  }
  await transaction.done
  return deleted
}

export async function clearStaleApiCache(): Promise<number> {
  const database = await getOpenLexDatabase()
  const transaction = database.transaction('apiCache', 'readwrite')
  let deleted = 0
  let cursor = await transaction.store.openCursor()
  while (cursor) {
    if (cursor.value.schemaVersion !== CACHE_SCHEMA_VERSION) {
      await cursor.delete()
      deleted += 1
    }
    cursor = await cursor.continue()
  }
  await transaction.done
  return deleted
}

export async function getApiCacheCount(): Promise<number> {
  const database = await getOpenLexDatabase()
  return database.count('apiCache')
}
