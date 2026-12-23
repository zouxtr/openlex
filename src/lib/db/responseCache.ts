import { APP_RELEASE } from '../../app/release'
import { ApiError } from '../api/errors'
import {
  localStoreClear,
  localStoreCount,
  localStoreDelete,
  localStoreEntries,
  localStoreGet,
  localStorePut,
} from './storage'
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
  const key = buildApiCacheKey(parts)
  const record = await localStoreGet<ApiCacheRecord>('apiCache', key)
  if (!record) return null
  const now = options.now ?? Date.now()
  if (record.schemaVersion !== CACHE_SCHEMA_VERSION || record.expiresAt <= now) {
    await localStoreDelete('apiCache', key)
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
  await localStorePut('apiCache', key, record)

  const entries = await localStoreEntries<ApiCacheRecord>('apiCache')
  const remaining: Array<{ key: string; record: ApiCacheRecord }> = []
  for (const entry of entries) {
    if (entry.value.expiresAt <= now) {
      await localStoreDelete('apiCache', entry.key)
    } else {
      remaining.push({ key: entry.key, record: entry.value })
    }
  }

  if (remaining.length > maxEntries) {
    remaining.sort(
      (left, right) =>
        left.record.createdAt - right.record.createdAt || left.key.localeCompare(right.key),
    )
    const removeCount = remaining.length - maxEntries
    for (const entry of remaining.slice(0, removeCount)) {
      await localStoreDelete('apiCache', entry.key)
    }
  }
}

export async function pruneExpiredApiCache(now = Date.now()): Promise<number> {
  const entries = await localStoreEntries<ApiCacheRecord>('apiCache')
  let deleted = 0
  for (const entry of entries) {
    if (entry.value.expiresAt <= now) {
      await localStoreDelete('apiCache', entry.key)
      deleted += 1
    }
  }
  return deleted
}

export async function clearApiCache(filter: CacheClearFilter = {}): Promise<number> {
  if (filter.provider === undefined && filter.category === undefined) {
    return localStoreClear('apiCache')
  }
  const entries = await localStoreEntries<ApiCacheRecord>('apiCache')
  let deleted = 0
  for (const entry of entries) {
    const record = entry.value
    const matches =
      (filter.provider === undefined || record.provider === filter.provider) &&
      (filter.category === undefined || record.category === filter.category)
    if (matches) {
      await localStoreDelete('apiCache', entry.key)
      deleted += 1
    }
  }
  return deleted
}

export async function clearStaleApiCache(): Promise<number> {
  const entries = await localStoreEntries<ApiCacheRecord>('apiCache')
  let deleted = 0
  for (const entry of entries) {
    if (entry.value.schemaVersion !== CACHE_SCHEMA_VERSION) {
      await localStoreDelete('apiCache', entry.key)
      deleted += 1
    }
  }
  return deleted
}

export async function getApiCacheCount(): Promise<number> {
  return localStoreCount('apiCache')
}
