import {
  LANGUAGES,
  getLanguage,
  type LanguagePair,
} from './languages'

export type PairEvidenceKind =
  | 'wiktionary-english-evidence'
  | 'source-definitions-machine-translation'

export interface PairCoverage {
  readonly supported: boolean
  readonly evidence: PairEvidenceKind | null
  readonly coverage: string
  readonly limits: string
}

/**
 * A pair is advertised only when both languages are registered with the
 * Wiktionary lexical provider and the configured translation provider paths.
 * Same-language and unknown pairs are never listed.
 */
export function isSupportedLanguagePair(pair: LanguagePair): boolean {
  const source = getLanguage(pair.source)
  const target = getLanguage(pair.target)
  if (!source || !target || source.code === target.code) return false
  return (
    source.capabilities.lexical === 'wiktionary' &&
    source.capabilities.translation === 'configured-provider' &&
    target.capabilities.lexical === 'wiktionary' &&
    target.capabilities.translation === 'configured-provider'
  )
}

export function describeLanguagePairCoverage(pair: LanguagePair): PairCoverage {
  if (!isSupportedLanguagePair(pair)) {
    return {
      supported: false,
      evidence: null,
      coverage: 'This pair is not supported by the registered providers.',
      limits: 'Choose two different registered languages.',
    }
  }

  if (pair.source === 'en') {
    return {
      supported: true,
      evidence: 'wiktionary-english-evidence',
      coverage:
        'English Wiktionary translations into the target language, grouped by gloss and kept separate from unmatched glosses.',
      limits:
        'Translation tables and target-language coverage vary by English Wiktionary entry; missing glosses are reported rather than invented.',
    }
  }

  if (pair.target === 'en') {
    return {
      supported: true,
      evidence: 'wiktionary-english-evidence',
      coverage:
        'English glosses extracted from the source-language Wiktionary entry, without machine translation being merged into senses.',
      limits:
        'An entry may lack English definitions or the requested language section; missing content is reported with a source link.',
    }
  }

  return {
    supported: true,
    evidence: 'source-definitions-machine-translation',
    coverage:
      'Source-language Wiktionary definitions plus a separately badged machine translation of the headword from the active translation provider.',
    limits:
      'The target translation is machine output, not a dictionary sense. Machine quality and provider quota vary, and the source entry may be missing.',
  }
}

export function listSupportedLanguagePairs(): LanguagePair[] {
  const pairs: LanguagePair[] = []
  for (const source of LANGUAGES) {
    for (const target of LANGUAGES) {
      const pair: LanguagePair = { source: source.code, target: target.code }
      if (isSupportedLanguagePair(pair)) pairs.push(pair)
    }
  }
  return pairs
}
