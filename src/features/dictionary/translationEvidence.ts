import type { LanguageCode } from '../../data/languages'
import type { NormalizedLexicalEntry } from '../../lib/lexical/models'

export interface SenseTranslationEvidence {
  readonly posName: string
  readonly senseId: string
  readonly definition: string
  readonly terms: readonly string[]
  readonly labels: readonly string[]
}

export interface GlossTranslationEvidence {
  readonly posName: string
  readonly gloss: string
  readonly terms: readonly string[]
  readonly labels: readonly string[]
}

export interface DictionaryTranslationsEvidence {
  readonly bySense: readonly SenseTranslationEvidence[]
  readonly byGloss: readonly GlossTranslationEvidence[]
  readonly totalTerms: number
}

export interface EnglishGlossEvidence {
  readonly posName: string
  readonly senseId: string
  readonly definition: string
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)]
}

export function collectDictionaryTranslations(
  entry: NormalizedLexicalEntry,
  targetLanguage: LanguageCode,
): DictionaryTranslationsEvidence {
  const bySense: SenseTranslationEvidence[] = []
  const byGloss: GlossTranslationEvidence[] = []
  const allTerms = new Set<string>()

  for (const part of entry.partsOfSpeech) {
    for (const sense of part.senses) {
      const terms = uniqueStrings(
        sense.translations
          .filter((translation) => translation.language === targetLanguage)
          .flatMap((translation) => translation.terms),
      )
      if (terms.length === 0) continue
      const labels = uniqueStrings(
        sense.translations
          .filter((translation) => translation.language === targetLanguage)
          .flatMap((translation) => translation.labels),
      )
      for (const term of terms) allTerms.add(term)
      bySense.push({
        posName: part.name,
        senseId: sense.id,
        definition: sense.definition,
        terms,
        labels,
      })
    }

    for (const group of part.translationGroups) {
      if (group.senseId) continue
      const terms = uniqueStrings(
        group.translations
          .filter((translation) => translation.language === targetLanguage)
          .flatMap((translation) => translation.terms),
      )
      if (terms.length === 0) continue
      const labels = uniqueStrings(
        group.translations
          .filter((translation) => translation.language === targetLanguage)
          .flatMap((translation) => translation.labels),
      )
      for (const term of terms) allTerms.add(term)
      byGloss.push({
        posName: part.name,
        gloss: group.gloss,
        terms,
        labels,
      })
    }
  }

  return { bySense, byGloss, totalTerms: allTerms.size }
}

export function collectEnglishGlosses(
  entry: NormalizedLexicalEntry,
): EnglishGlossEvidence[] {
  return entry.partsOfSpeech.flatMap((part) =>
    part.senses.map((sense) => ({
      posName: part.name,
      senseId: sense.id,
      definition: sense.definition,
    })),
  )
}
