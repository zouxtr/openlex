import { z } from 'zod'
import { getLanguage, type Language, type LanguageCode } from '../../data/languages'
import { cancelledError, ApiError, isApiError } from './errors'
import { RequestCoalescer } from './coalesce'
import { ConcurrencyLimiter } from './concurrency'
import { fetchJson } from './http'
import { API_POLICY } from './policy'
import type { LexicalProvider } from './providers'
import {
  buildApiCacheKey,
  getCachedResponse,
  putCachedResponse,
  type ApiCacheKeyParts,
} from '../db/responseCache'
import type { InflectionSection, NormalizedLexicalEntry } from '../lexical/models'
import {
  mergeTranslationSubpage,
  parseWiktionaryResponse,
} from '../lexical/wiktionaryParser'

const WIKTIONARY_API = 'https://en.wiktionary.org/w/api.php'

export interface WiktionaryProviderOptions {
  readonly fetchImpl?: typeof fetch
  readonly limiter?: ConcurrencyLimiter
  readonly apiUrl?: string
  readonly suggestionsLimit?: number
  readonly nearbyLimit?: number
  readonly now?: () => number
}

const sharedLimiter = new ConcurrencyLimiter(API_POLICY.wikimedia.maxConcurrent)

const nearbyTitlesResponseSchema = z.looseObject({
  query: z
    .looseObject({
      allpages: z
        .array(
          z.looseObject({
            title: z.string().trim().min(1),
          }),
        )
        .optional(),
    })
    .optional(),
  error: z
    .looseObject({
      code: z.string(),
      info: z.string().optional(),
    })
    .optional(),
})

function parseNearbyTitlesResponse(
  payload: unknown,
  term: string,
  limit: number,
): string[] {
  const parsed = nearbyTitlesResponseSchema.safeParse(payload)
  if (!parsed.success) {
    throw new ApiError('invalid-response', 'The dictionary returned invalid nearby titles.', {
      provider: 'wiktionary',
    })
  }
  if (!parsed.data.query?.allpages) return []
  const seen = new Set<string>()
  const normalizedTerm = term.toLowerCase()
  const titles: string[] = []
  for (const page of parsed.data.query.allpages) {
    const title = page.title.trim()
    const key = title.toLowerCase()
    if (!title || key === normalizedTerm || seen.has(key)) continue
    seen.add(key)
    titles.push(title)
    if (titles.length >= limit) break
  }
  return titles
}

function parseOpenSearchResponse(payload: unknown, limit: number): string[] {
  if (
    !Array.isArray(payload) ||
    typeof payload[0] !== 'string' ||
    !Array.isArray(payload[1])
  ) {
    throw new ApiError('invalid-response', 'The dictionary returned invalid suggestions.', {
      provider: 'wiktionary',
    })
  }
  return payload[1]
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim())
    .slice(0, limit)
}

function validateApiLanguage(language: LanguageCode): Language {
  const value = getLanguage(language)
  if (!value) {
    throw new ApiError('invalid-request', `Unknown language: ${String(language)}`, {
      provider: 'wiktionary',
    })
  }
  return value
}

export class WiktionaryProvider implements LexicalProvider {
  readonly id = 'wiktionary'

  private readonly fetchImpl?: typeof fetch
  private readonly limiter: ConcurrencyLimiter
  private readonly apiUrl: string
  private readonly suggestionsLimit: number
  private readonly nearbyLimit: number
  private readonly now: () => number
  private readonly coalescer = new RequestCoalescer()

  constructor(options: WiktionaryProviderOptions = {}) {
    this.fetchImpl = options.fetchImpl
    this.limiter = options.limiter ?? sharedLimiter
    this.apiUrl = options.apiUrl ?? WIKTIONARY_API
    this.suggestionsLimit = options.suggestionsLimit ?? API_POLICY.suggestions.limit
    this.nearbyLimit = options.nearbyLimit ?? 5
    this.now = options.now ?? Date.now
  }

  async getEntry(
    term: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<NormalizedLexicalEntry> {
    const normalizedTerm = term.trim()
    if (!normalizedTerm) {
      throw new ApiError('invalid-request', 'Enter a word to look up.', {
        provider: this.id,
        code: 'empty-term',
      })
    }
    if ([...normalizedTerm].length > 200) {
      throw new ApiError('invalid-request', 'The dictionary term is too long.', {
        provider: this.id,
        code: 'term-too-long',
      })
    }
    validateApiLanguage(language)

    const parts: ApiCacheKeyParts = {
      provider: this.id,
      category: 'entry',
      sourceLanguage: language,
      input: normalizedTerm,
    }

    return this.cachedRead(parts, signal, async (requestSignal) => {
      const payload = await this.fetchParsePage(normalizedTerm, requestSignal)
      let entry = parseWiktionaryResponse(payload, language, {
        retrievedAt: new Date(this.now()).toISOString(),
      })

      if (language === 'en' && entry.translationSubpage) {
        try {
          const translationPayload = await this.fetchParsePage(
            entry.translationSubpage,
            requestSignal,
          )
          entry = mergeTranslationSubpage(entry, translationPayload)
        } catch (error) {
          if (!isApiError(error) || error.kind !== 'not-found') throw error
        }
      }

      return entry
    })
  }

  async getSuggestions(
    prefix: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<string[]> {
    const normalizedPrefix = prefix.trim()
    if (!normalizedPrefix) return []
    const languageInfo = validateApiLanguage(language)

    const parts: ApiCacheKeyParts = {
      provider: this.id,
      category: 'suggestions',
      sourceLanguage: language,
      input: normalizedPrefix,
    }

    return this.cachedRead(parts, signal, async (requestSignal) => {
      const url = new URL(
        `https://${languageInfo.wiktionary}.wiktionary.org/w/api.php`,
      )
      url.searchParams.set('action', 'opensearch')
      url.searchParams.set('search', normalizedPrefix)
      url.searchParams.set('limit', String(this.suggestionsLimit))
      url.searchParams.set('namespace', '0')
      url.searchParams.set('format', 'json')
      url.searchParams.set('origin', '*')

      const payload = await this.limiter.run(
        (attemptSignal) =>
          fetchJson<unknown>(url.toString(), {
            headers: { Accept: 'application/json' },
            signal: attemptSignal,
            provider: this.id,
            timeoutMs: API_POLICY.wikimedia.timeoutMs,
            maxRetries: API_POLICY.wikimedia.maxRetries,
            retryBaseDelayMs: API_POLICY.wikimedia.retryBaseDelayMs,
            ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}),
          }),
        requestSignal,
      )

      return parseOpenSearchResponse(payload, this.suggestionsLimit)
    })
  }

  async getConjugation(
    term: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<InflectionSection[]> {
    const entry = await this.getEntry(term, language, signal)
    return entry.inflections
  }

  async getNearbyTitles(
    term: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<string[]> {
    const normalizedTerm = term.trim()
    if (!normalizedTerm) {
      throw new ApiError('invalid-request', 'Enter a word to find nearby titles.', {
        provider: this.id,
        code: 'empty-term',
      })
    }
    if ([...normalizedTerm].length > 200) {
      throw new ApiError('invalid-request', 'The dictionary term is too long.', {
        provider: this.id,
        code: 'term-too-long',
      })
    }
    const languageInfo = validateApiLanguage(language)

    const parts: ApiCacheKeyParts = {
      provider: this.id,
      category: 'nearby',
      sourceLanguage: language,
      input: normalizedTerm,
    }

    return this.cachedRead(parts, signal, async (requestSignal) => {
      const url = new URL(
        `https://${languageInfo.wiktionary}.wiktionary.org/w/api.php`,
      )
      url.searchParams.set('action', 'query')
      url.searchParams.set('list', 'allpages')
      url.searchParams.set('apfrom', normalizedTerm)
      url.searchParams.set('aplimit', String(this.nearbyLimit + 1))
      url.searchParams.set('apnamespace', '0')
      url.searchParams.set('format', 'json')
      url.searchParams.set('origin', '*')

      const payload = await this.limiter.run(
        (attemptSignal) =>
          fetchJson<unknown>(url.toString(), {
            headers: { Accept: 'application/json' },
            signal: attemptSignal,
            provider: this.id,
            timeoutMs: API_POLICY.wikimedia.timeoutMs,
            maxRetries: API_POLICY.wikimedia.maxRetries,
            retryBaseDelayMs: API_POLICY.wikimedia.retryBaseDelayMs,
            ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}),
          }),
        requestSignal,
      )

      return parseNearbyTitlesResponse(payload, normalizedTerm, this.nearbyLimit)
    })
  }

  private fetchParsePage(pageTitle: string, signal: AbortSignal): Promise<unknown> {
    const url = new URL(this.apiUrl)
    url.searchParams.set('action', 'parse')
    url.searchParams.set('page', pageTitle)
    url.searchParams.set('prop', 'text|revid')
    url.searchParams.set('format', 'json')
    url.searchParams.set('origin', '*')
    url.searchParams.set('redirects', '1')

    return this.limiter.run(
      (attemptSignal) =>
        fetchJson<unknown>(url.toString(), {
          headers: { Accept: 'application/json' },
          signal: attemptSignal,
          provider: this.id,
          timeoutMs: API_POLICY.wikimedia.timeoutMs,
          maxRetries: API_POLICY.wikimedia.maxRetries,
          retryBaseDelayMs: API_POLICY.wikimedia.retryBaseDelayMs,
          ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}),
        }),
      signal,
    )
  }

  private async cachedRead<T>(
    parts: ApiCacheKeyParts,
    signal: AbortSignal | undefined,
    loader: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (signal?.aborted) throw cancelledError(this.id, signal.reason)

    let cached: T | null = null
    try {
      cached = await getCachedResponse<T>(parts, { now: this.now() })
    } catch {
      cached = null
    }
    if (cached !== null) {
      if (signal?.aborted) throw cancelledError(this.id, signal.reason)
      return cached
    }

    const cacheKey = buildApiCacheKey(parts)
    return this.coalescer.run(
      cacheKey,
      async (sharedSignal) => {
        let rechecked: T | null = null
        try {
          rechecked = await getCachedResponse<T>(parts, { now: this.now() })
        } catch {
          rechecked = null
        }
        if (rechecked !== null) return rechecked

        const value = await loader(sharedSignal)
        try {
          await putCachedResponse(parts, value, { now: this.now() })
        } catch {
          return value
        }
        return value
      },
      signal,
    )
  }
}
