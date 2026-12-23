import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAIR,
  LANGUAGES,
  getLanguage,
  getLanguageBySlug,
  isLanguageCode,
  isLanguagePair,
  listLanguagePairs,
  normalizeLanguagePair,
  pairLabel,
  pairToSlug,
  parsePairSlug,
  swapLanguagePair,
  withSourceLanguage,
  withTargetLanguage,
} from './languages'

describe('language registry', () => {
  it('has at least 30 registered languages with unique codes, slugs and names', () => {
    expect(LANGUAGES.length).toBeGreaterThanOrEqual(30)
    expect(new Set(LANGUAGES.map((language) => language.code)).size).toBe(LANGUAGES.length)
    expect(new Set(LANGUAGES.map((language) => language.slug)).size).toBe(LANGUAGES.length)
    expect(new Set(LANGUAGES.map((language) => language.name)).size).toBe(LANGUAGES.length)
    for (const language of LANGUAGES) {
      expect(language.direction === 'ltr' || language.direction === 'rtl').toBe(true)
      expect(language.wiktionary.length).toBeGreaterThan(0)
      expect(language.translation.length).toBeGreaterThan(0)
      expect(language.speechLocale.length).toBeGreaterThan(0)
      expect(language.capabilities).toEqual({
        lexical: 'wiktionary',
        translation: 'configured-provider',
        speech: 'browser-only',
      })
    }
  })

  it('marks right-to-left languages and exposes script metadata', () => {
    expect(getLanguage('ar')).toMatchObject({ direction: 'rtl', script: 'Arab' })
    expect(getLanguage('he')).toMatchObject({ direction: 'rtl', script: 'Hebr' })
    expect(getLanguage('fa')).toMatchObject({ direction: 'rtl', script: 'Arab' })
    expect(getLanguage('de')).toMatchObject({ direction: 'ltr', script: 'Latn' })
  })

  it('looks up languages by code and slug with safe unknown fallbacks', () => {
    expect(getLanguage('en')?.name).toBe('English')
    expect(getLanguageBySlug('german')?.code).toBe('de')
    expect(getLanguage('not-a-language')).toBeUndefined()
    expect(getLanguageBySlug('not-a-slug')).toBeUndefined()
    expect(isLanguageCode('de')).toBe(true)
    expect(isLanguageCode('klingon')).toBe(false)
    expect(isLanguageCode(null)).toBe(false)
  })
})

describe('language pairs', () => {
  it('round-trips every valid pair through its slug', () => {
    const pairs = listLanguagePairs()
    expect(pairs).toHaveLength(LANGUAGES.length * (LANGUAGES.length - 1))
    for (const pair of pairs) {
      expect(parsePairSlug(pairToSlug(pair))).toEqual(pair)
    }
  })

  it('rejects malformed, unknown, same-language and oversized slugs', () => {
    expect(parsePairSlug('german-english')).toEqual({ source: 'de', target: 'en' })
    expect(parsePairSlug('english-french')).toEqual({ source: 'en', target: 'fr' })
    expect(parsePairSlug('')).toBeNull()
    expect(parsePairSlug('german')).toBeNull()
    expect(parsePairSlug('german-german')).toBeNull()
    expect(parsePairSlug('german-klingon')).toBeNull()
    expect(parsePairSlug('german-english-extra')).toBeNull()
    expect(parsePairSlug('-english')).toBeNull()
  })

  it('validates, normalizes and labels pairs', () => {
    expect(isLanguagePair(DEFAULT_PAIR)).toBe(true)
    expect(normalizeLanguagePair({ source: 'fr', target: 'de' })).toEqual({
      source: 'fr',
      target: 'de',
    })
    expect(normalizeLanguagePair({ source: 'fr', target: 'fr' })).toBeNull()
    expect(normalizeLanguagePair(null)).toBeNull()
    expect(normalizeLanguagePair('fr-de')).toBeNull()
    expect(pairLabel({ source: 'de', target: 'en' })).toBe('German → English')
    expect(pairToSlug({ source: 'de', target: 'en' })).toBe('german-english')
  })

  it('swaps languages and preserves a distinct pair when a selector collides', () => {
    const pair = { source: 'en', target: 'de' } as const
    expect(swapLanguagePair(pair)).toEqual({ source: 'de', target: 'en' })
    expect(withSourceLanguage(pair, 'de')).toEqual({ source: 'de', target: 'en' })
    expect(withSourceLanguage(pair, 'en')).toBe(pair)
    expect(withSourceLanguage(pair, 'fr')).toEqual({ source: 'fr', target: 'de' })
    expect(withTargetLanguage(pair, 'en')).toEqual({ source: 'de', target: 'en' })
    expect(withTargetLanguage(pair, 'de')).toBe(pair)
    expect(withTargetLanguage(pair, 'fr')).toEqual({ source: 'en', target: 'fr' })
  })
})
