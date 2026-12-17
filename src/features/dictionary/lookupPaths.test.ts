import { describe, expect, it } from 'vitest'
import type { LanguagePair } from '../../data/languages'
import {
  lookupPath,
  relationLookupPath,
  reversePair,
} from './lookupPaths'

const deEn: LanguagePair = { source: 'de', target: 'en' }

describe('dictionary lookup paths', () => {
  it('builds encoded lookup paths and reverse pairs', () => {
    expect(lookupPath(deEn, 'Haus')).toBe('/translate/german-english/Haus')
    expect(lookupPath(deEn, 'zur Verfügung')).toBe(
      '/translate/german-english/zur%20Verf%C3%BCgung',
    )
    expect(lookupPath({ source: 'ar', target: 'en' }, 'كتاب')).toBe(
      '/translate/arabic-english/%D9%83%D8%AA%D8%A7%D8%A8',
    )
    expect(reversePair(deEn)).toEqual({ source: 'en', target: 'de' })
  })

  it('keeps relation lookups in the correct source language and pair', () => {
    expect(relationLookupPath(deEn, 'de', 'kommen')).toBe(
      '/translate/german-english/kommen',
    )
    expect(relationLookupPath(deEn, undefined, 'Haus')).toBe(
      '/translate/german-english/Haus',
    )
    expect(relationLookupPath(deEn, 'fr', 'maison')).toBe(
      '/translate/french-english/maison',
    )
    expect(relationLookupPath(deEn, 'en', 'house')).toBe(
      '/translate/english-german/house',
    )
  })
})
