import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { APP_RELEASE } from '../../app/release'
import { ApiError } from '../api/errors'
import {
  closeOpenLexDatabase,
  deleteOpenLexDatabase,
  getOpenLexDatabase,
} from './database'
import {
  buildApiCacheKey,
  CACHE_MAX_ENTRIES,
  CACHE_SCHEMA_VERSION,
  clearApiCache,
  clearStaleApiCache,
  DEFAULT_CACHE_TTL_MS,
  getApiCacheCount,
  getCachedResponse,
  pruneExpiredApiCache,
  putCachedResponse,
  type ApiCacheKeyParts,
} from './responseCache'
import type { ApiCacheRecord } from './schema'

const entryParts: ApiCacheKeyParts = {
  provider: 'wiktionary',
  category: 'entry',
  sourceLanguage: 'de',
  input: 'Haus',
}

function parts(overrides: Partial<ApiCacheKeyParts>): ApiCacheKeyParts {
  return { ...entryParts, ...overrides }
}

describe('API response cache', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('round-trips normalized values and scopes keys by provider, category, language and input', async () => {
    const value = { title: 'Haus', senses: [{ definition: 'house' }] }
    await putCachedResponse(entryParts, value, { now: 1_000, ttlMs: 10_000 })
    await expect(getCachedResponse(entryParts, { now: 2_000 })).resolves.toEqual(value)

    const variants = [
      parts({ provider: 'other' }),
      parts({ category: 'translation' }),
      parts({ sourceLanguage: 'fr' }),
      parts({ targetLanguage: 'en' }),
      parts({ input: 'haus' }),
    ]
    for (const variant of variants) {
      await expect(getCachedResponse(variant, { now: 2_000 })).resolves.toBeNull()
    }
  })

  it('includes the app release in keys and schema versions', () => {
    expect(CACHE_SCHEMA_VERSION).toBe(APP_RELEASE)
    const key = buildApiCacheKey(entryParts)
    expect(JSON.parse(key)).toEqual([
      APP_RELEASE,
      'wiktionary',
      'entry',
      'de',
      null,
      'Haus',
    ])
    expect(CACHE_MAX_ENTRIES).toBe(500)
    expect(DEFAULT_CACHE_TTL_MS.translation).toBeGreaterThan(DEFAULT_CACHE_TTL_MS.suggestions)
  })

  it('expires records at their TTL boundary and removes them', async () => {
    await putCachedResponse(entryParts, { safe: true }, { now: 1_000, ttlMs: 100 })
    await expect(getCachedResponse(entryParts, { now: 1_099 })).resolves.toEqual({ safe: true })
    await expect(getCachedResponse(entryParts, { now: 1_100 })).resolves.toBeNull()
    await expect(getApiCacheCount()).resolves.toBe(0)
  })

  it('does not return records from an incompatible schema version', async () => {
    const key = buildApiCacheKey(entryParts)
    const database = await getOpenLexDatabase()
    const stale: ApiCacheRecord = {
      provider: entryParts.provider,
      category: entryParts.category,
      sourceLanguage: entryParts.sourceLanguage,
      input: entryParts.input,
      value: { title: 'stale' },
      createdAt: 1,
      expiresAt: 9_999_999_999_999,
      schemaVersion: 'old-release',
    }
    await database.put('apiCache', stale, key)
    await expect(getCachedResponse(entryParts, { now: 2 })).resolves.toBeNull()
    await expect(getApiCacheCount()).resolves.toBe(0)

    await database.put('apiCache', stale, key)
    await expect(clearStaleApiCache()).resolves.toBe(1)
    await expect(getApiCacheCount()).resolves.toBe(0)
  })

  it('rejects raw HTML, non-plain objects, cycles and non-finite values', async () => {
    const invalidValues: unknown[] = [
      { definition: '<p>raw remote HTML</p>' },
      { rawHtml: 'text' },
      { wikitext: '{{template}}' },
      { value: Number.NaN },
      { value: Infinity },
      { date: new Date() },
      { value: () => 'nope' },
    ]
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    invalidValues.push(cyclic)

    for (const [index, invalid] of invalidValues.entries()) {
      await expect(
        putCachedResponse(parts({ input: `invalid-${index}` }), invalid, {
          now: 1_000,
          ttlMs: 100,
        }),
      ).rejects.toMatchObject({ kind: 'invalid-request' })
    }
    await expect(getApiCacheCount()).resolves.toBe(0)

    await putCachedResponse(entryParts, { definition: 'Use < and > as symbols' }, { now: 1_000 })
    await expect(getCachedResponse(entryParts, { now: 1_001 })).resolves.toEqual({
      definition: 'Use < and > as symbols',
    })
  })

  it('rejects non-positive TTL values', async () => {
    await expect(
      putCachedResponse(entryParts, { safe: true }, { now: 1_000, ttlMs: 0 }),
    ).rejects.toBeInstanceOf(ApiError)
  })

  it('bounds the number of entries and evicts the oldest records', async () => {
    for (let index = 0; index < 3; index += 1) {
      await putCachedResponse(
        parts({ input: `word-${index}` }),
        { index },
        { now: 1_000 + index, ttlMs: 60_000, maxEntries: 2 },
      )
    }
    await expect(getApiCacheCount()).resolves.toBe(2)
    await expect(getCachedResponse(parts({ input: 'word-0' }), { now: 1_010 })).resolves.toBeNull()
    await expect(getCachedResponse(parts({ input: 'word-1' }), { now: 1_010 })).resolves.toEqual({
      index: 1,
    })
    await expect(getCachedResponse(parts({ input: 'word-2' }), { now: 1_010 })).resolves.toEqual({
      index: 2,
    })
  })

  it('prunes expired entries during writes and can prune on demand', async () => {
    await putCachedResponse(parts({ input: 'expired' }), { a: 1 }, { now: 0, ttlMs: 10 })
    await putCachedResponse(parts({ input: 'fresh' }), { b: 2 }, { now: 100, ttlMs: 1_000 })
    await expect(getApiCacheCount()).resolves.toBe(1)

    await putCachedResponse(parts({ input: 'future' }), { c: 3 }, {
      now: 1_050,
      ttlMs: 1_000,
    })
    await expect(getApiCacheCount()).resolves.toBe(2)
    await expect(pruneExpiredApiCache(1_150)).resolves.toBe(1)
    await expect(getApiCacheCount()).resolves.toBe(1)
  })

  it('clears all entries or filters by provider and category', async () => {
    await putCachedResponse(
      parts({ provider: 'wiktionary', category: 'entry', input: 'a' }),
      { a: 1 },
      { now: 1, ttlMs: 10_000 },
    )
    await putCachedResponse(
      parts({ provider: 'wiktionary', category: 'suggestions', input: 'b' }),
      { b: 2 },
      { now: 1, ttlMs: 10_000 },
    )
    await putCachedResponse(
      parts({ provider: 'mymemory', category: 'translation', input: 'c' }),
      { c: 3 },
      { now: 1, ttlMs: 10_000 },
    )

    await expect(clearApiCache({ category: 'entry' })).resolves.toBe(1)
    await expect(getApiCacheCount()).resolves.toBe(2)
    await expect(clearApiCache({ provider: 'mymemory' })).resolves.toBe(1)
    await expect(getApiCacheCount()).resolves.toBe(1)
    await expect(clearApiCache()).resolves.toBe(1)
    await expect(getApiCacheCount()).resolves.toBe(0)
  })
})
