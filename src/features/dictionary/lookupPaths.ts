import {
  isLanguageCode,
  pairToSlug,
  withSourceLanguage,
  type LanguageCode,
  type LanguagePair,
} from '../../data/languages'

export function lookupPath(pair: LanguagePair, term: string): string {
  return `/translate/${pairToSlug(pair)}/${encodeURIComponent(term)}`
}

export function relationLookupPath(
  pair: LanguagePair,
  language: LanguageCode | undefined,
  target: string,
): string {
  if (language && isLanguageCode(language)) {
    return lookupPath(withSourceLanguage(pair, language), target)
  }
  return lookupPath(pair, target)
}

export function reversePair(pair: LanguagePair): LanguagePair {
  return { source: pair.target, target: pair.source }
}
