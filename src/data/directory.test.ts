import { describe, expect, it } from 'vitest'
import {
  describeLanguagePairCoverage,
  isSupportedLanguagePair,
  listSupportedLanguagePairs,
} from './directory'
import { pairToSlug } from './languages'

describe('language-pair directory registry', () => {
  it('lists only distinct registered pairs that satisfy provider capability flags', () => {
    const pairs = listSupportedLanguagePairs()
    expect(pairs.length).toBeGreaterThan(0)
    for (const pair of pairs) {
      expect(pair.source).not.toBe(pair.target)
      expect(isSupportedLanguagePair(pair)).toBe(true)
      expect(pairToSlug(pair)).toContain('-')
    }
    expect(pairs.some((pair) => pair.source === 'de' && pair.target === 'en')).toBe(true)
    expect(pairs.some((pair) => pair.source === 'fr' && pair.target === 'de')).toBe(true)
  })

  it('rejects same-language and unknown pairs', () => {
    expect(isSupportedLanguagePair({ source: 'de', target: 'de' })).toBe(false)
    expect(
      isSupportedLanguagePair({
        source: 'de',
        target: 'xx' as never,
      }),
    ).toBe(false)
    expect(
      describeLanguagePairCoverage({ source: 'de', target: 'de' }),
    ).toMatchObject({ supported: false, evidence: null })
  })

  it('states distinct coverage and limits for English-involving and non-English pairs', () => {
    const englishSource = describeLanguagePairCoverage({ source: 'en', target: 'de' })
    expect(englishSource).toMatchObject({
      supported: true,
      evidence: 'wiktionary-english-evidence',
    })
    expect(englishSource.coverage).toMatch(/translation/i)
    expect(englishSource.limits).toMatch(/vary|missing/i)

    const englishTarget = describeLanguagePairCoverage({ source: 'de', target: 'en' })
    expect(englishTarget).toMatchObject({
      supported: true,
      evidence: 'wiktionary-english-evidence',
    })
    expect(englishTarget.coverage).toMatch(/English glosses/i)

    const nonEnglish = describeLanguagePairCoverage({ source: 'de', target: 'fr' })
    expect(nonEnglish).toMatchObject({
      supported: true,
      evidence: 'source-definitions-machine-translation',
    })
    expect(nonEnglish.coverage).toMatch(/machine translation/i)
    expect(nonEnglish.limits).toMatch(/not a dictionary sense/i)
  })
})
