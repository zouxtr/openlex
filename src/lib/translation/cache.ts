import type { LanguageCode } from '../../data/languages'
import {
  getCachedResponse,
  putCachedResponse,
} from '../db/responseCache'
import type { TranslationProvider } from '../api/providers'

export interface TranslationCache {
  get(input: string): Promise<string | null>
  set(input: string, value: string): Promise<void>
}

export function providerCacheNamespace(provider: TranslationProvider): string {
  return provider.cacheNamespace ?? provider.id
}

export function createIndexedDbTranslationCache(
  provider: TranslationProvider,
  source: LanguageCode,
  target: LanguageCode,
): TranslationCache {
  const providerNamespace = providerCacheNamespace(provider)
  return {
    async get(input) {
      const value = await getCachedResponse<unknown>({
        provider: providerNamespace,
        category: 'translation',
        sourceLanguage: source,
        targetLanguage: target,
        input,
      })
      return typeof value === 'string' && value.trim() ? value : null
    },
    async set(input, value) {
      await putCachedResponse(
        {
          provider: providerNamespace,
          category: 'translation',
          sourceLanguage: source,
          targetLanguage: target,
          input,
        },
        value,
      )
    },
  }
}

export function createMemoryTranslationCache(): TranslationCache {
  const values = new Map<string, string>()
  return {
    async get(input) {
      return values.get(input) ?? null
    },
    async set(input, value) {
      values.set(input, value)
    },
  }
}
