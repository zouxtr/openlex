import type { LanguageCode } from '../../data/languages'
import type { InflectionSection, NormalizedLexicalEntry } from '../lexical/models'

export interface ProviderAttribution {
  readonly name: string
  readonly url: string
  readonly notice: string
}

export interface TranslationProviderLimits {
  readonly maxRequestBytes: number
  readonly dailyCharacterLimit?: number
  readonly dailyCharacterLimitWithContact?: number
  readonly note: string
}

export interface TranslationProvider {
  readonly id: string
  readonly label: string
  /** Optional non-secret namespace used to keep cache entries separate per endpoint. */
  readonly cacheNamespace?: string
  readonly attribution: ProviderAttribution
  readonly limits: TranslationProviderLimits
  translate(
    text: string,
    source: LanguageCode,
    target: LanguageCode,
    signal?: AbortSignal,
  ): Promise<string>
}

export interface LexicalProvider {
  readonly id: string
  getEntry(
    term: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<NormalizedLexicalEntry>
  getSuggestions(
    prefix: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<string[]>
  getConjugation(
    term: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<InflectionSection[]>
  /**
   * Optional nearby-title lookup. Providers that cannot supply titles from a
   * language edition omit this method rather than inventing related words.
   */
  getNearbyTitles?(
    term: string,
    language: LanguageCode,
    signal?: AbortSignal,
  ): Promise<string[]>
}
