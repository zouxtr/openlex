import { describe, expect, it } from 'vitest'
import { getLexicalFixture } from '../../test/lexicalFixtures'
import {
  collectDictionaryTranslations,
  collectEnglishGlosses,
} from './translationEvidence'

describe('dictionary translation evidence', () => {
  it('collects matched sense translations and keeps unmatched gloss groups separate', () => {
    const entry = getLexicalFixture('en-house')

    const german = collectDictionaryTranslations(entry, 'de')
    expect(german.totalTerms).toBeGreaterThan(0)
    const houseSense = german.bySense.find(
      (item) =>
        item.definition.includes('abode of human beings') &&
        item.terms.includes('Haus'),
    )
    expect(houseSense).toBeDefined()
    expect(houseSense!.posName).toBe('Noun')
    expect(
      german.byGloss.some(
        (item) => item.gloss === 'dynasty, familiar descendance' && item.terms.includes('Haus'),
      ),
    ).toBe(true)
    expect(
      german.byGloss.some((item) => item.gloss === 'human abode'),
    ).toBe(false)

    const spanish = collectDictionaryTranslations(entry, 'es')
    expect(
      spanish.bySense.some((item) => item.terms.includes('casa') && item.terms.includes('casalicio')),
    ).toBe(true)
    const theatre = spanish.byGloss.find((item) => item.gloss === 'theatre')
    expect(theatre).toBeDefined()
    expect(theatre!.terms).toEqual(['teatro'])

    const french = collectDictionaryTranslations(entry, 'fr')
    expect(french.totalTerms).toBeGreaterThan(0)
  })

  it('collects English dictionary glosses for non-English entries', () => {
    const entry = getLexicalFixture('de-gehen')
    const glosses = collectEnglishGlosses(entry)
    expect(glosses.length).toBeGreaterThan(0)
    expect(glosses[0]?.posName).toBe('Verb')
    expect(glosses[0]?.definition.toLowerCase()).toContain('go')
  })

  it('returns empty evidence when the target language is absent', () => {
    const entry = getLexicalFixture('de-gehen')
    const evidence = collectDictionaryTranslations(entry, 'ja')
    expect(evidence).toEqual({ bySense: [], byGloss: [], totalTerms: 0 })
  })
})
