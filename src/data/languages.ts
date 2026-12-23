interface LanguageSeed {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly nativeName: string
  readonly direction: 'ltr' | 'rtl'
  readonly script: string
  readonly wiktionary: string
  readonly wiktionaryHeading?: string
  readonly translation: string
  readonly speechLocale: string
}

const languageSeeds = [
  { id: 'sq', slug: 'albanian', name: 'Albanian', nativeName: 'Shqip', direction: 'ltr', script: 'Latn', wiktionary: 'sq', translation: 'sq', speechLocale: 'sq-AL' },
  { id: 'ar', slug: 'arabic', name: 'Arabic', nativeName: 'العربية', direction: 'rtl', script: 'Arab', wiktionary: 'ar', translation: 'ar', speechLocale: 'ar-SA' },
  { id: 'bs', slug: 'bosnian', name: 'Bosnian', nativeName: 'Bosanski', direction: 'ltr', script: 'Latn', wiktionary: 'bs', translation: 'bs', speechLocale: 'bs-BA' },
  { id: 'bg', slug: 'bulgarian', name: 'Bulgarian', nativeName: 'Български', direction: 'ltr', script: 'Cyrl', wiktionary: 'bg', translation: 'bg', speechLocale: 'bg-BG' },
  { id: 'ca', slug: 'catalan', name: 'Catalan', nativeName: 'Català', direction: 'ltr', script: 'Latn', wiktionary: 'ca', translation: 'ca', speechLocale: 'ca-ES' },
  { id: 'zh', slug: 'chinese', name: 'Chinese', nativeName: '中文', direction: 'ltr', script: 'Hans', wiktionary: 'zh', translation: 'zh-CN', speechLocale: 'zh-CN' },
  { id: 'hr', slug: 'croatian', name: 'Croatian', nativeName: 'Hrvatski', direction: 'ltr', script: 'Latn', wiktionary: 'hr', translation: 'hr', speechLocale: 'hr-HR' },
  { id: 'cs', slug: 'czech', name: 'Czech', nativeName: 'Čeština', direction: 'ltr', script: 'Latn', wiktionary: 'cs', translation: 'cs', speechLocale: 'cs-CZ' },
  { id: 'da', slug: 'danish', name: 'Danish', nativeName: 'Dansk', direction: 'ltr', script: 'Latn', wiktionary: 'da', translation: 'da', speechLocale: 'da-DK' },
  { id: 'nl', slug: 'dutch', name: 'Dutch', nativeName: 'Nederlands', direction: 'ltr', script: 'Latn', wiktionary: 'nl', translation: 'nl', speechLocale: 'nl-NL' },
  { id: 'en', slug: 'english', name: 'English', nativeName: 'English', direction: 'ltr', script: 'Latn', wiktionary: 'en', translation: 'en', speechLocale: 'en-US' },
  { id: 'et', slug: 'estonian', name: 'Estonian', nativeName: 'Eesti', direction: 'ltr', script: 'Latn', wiktionary: 'et', translation: 'et', speechLocale: 'et-EE' },
  { id: 'fi', slug: 'finnish', name: 'Finnish', nativeName: 'Suomi', direction: 'ltr', script: 'Latn', wiktionary: 'fi', translation: 'fi', speechLocale: 'fi-FI' },
  { id: 'fr', slug: 'french', name: 'French', nativeName: 'Français', direction: 'ltr', script: 'Latn', wiktionary: 'fr', translation: 'fr', speechLocale: 'fr-FR' },
  { id: 'de', slug: 'german', name: 'German', nativeName: 'Deutsch', direction: 'ltr', script: 'Latn', wiktionary: 'de', translation: 'de', speechLocale: 'de-DE' },
  { id: 'el', slug: 'greek', name: 'Greek', nativeName: 'Ελληνικά', direction: 'ltr', script: 'Grek', wiktionary: 'el', translation: 'el', speechLocale: 'el-GR' },
  { id: 'he', slug: 'hebrew', name: 'Hebrew', nativeName: 'עברית', direction: 'rtl', script: 'Hebr', wiktionary: 'he', translation: 'he', speechLocale: 'he-IL' },
  { id: 'hi', slug: 'hindi', name: 'Hindi', nativeName: 'हिन्दी', direction: 'ltr', script: 'Deva', wiktionary: 'hi', translation: 'hi', speechLocale: 'hi-IN' },
  { id: 'hu', slug: 'hungarian', name: 'Hungarian', nativeName: 'Magyar', direction: 'ltr', script: 'Latn', wiktionary: 'hu', translation: 'hu', speechLocale: 'hu-HU' },
  { id: 'is', slug: 'icelandic', name: 'Icelandic', nativeName: 'Íslenska', direction: 'ltr', script: 'Latn', wiktionary: 'is', translation: 'is', speechLocale: 'is-IS' },
  { id: 'id', slug: 'indonesian', name: 'Indonesian', nativeName: 'Bahasa Indonesia', direction: 'ltr', script: 'Latn', wiktionary: 'id', translation: 'id', speechLocale: 'id-ID' },
  { id: 'it', slug: 'italian', name: 'Italian', nativeName: 'Italiano', direction: 'ltr', script: 'Latn', wiktionary: 'it', translation: 'it', speechLocale: 'it-IT' },
  { id: 'ja', slug: 'japanese', name: 'Japanese', nativeName: '日本語', direction: 'ltr', script: 'Jpan', wiktionary: 'ja', translation: 'ja', speechLocale: 'ja-JP' },
  { id: 'ko', slug: 'korean', name: 'Korean', nativeName: '한국어', direction: 'ltr', script: 'Hang', wiktionary: 'ko', translation: 'ko', speechLocale: 'ko-KR' },
  { id: 'la', slug: 'latin', name: 'Latin', nativeName: 'Latina', direction: 'ltr', script: 'Latn', wiktionary: 'la', translation: 'la', speechLocale: 'la' },
  { id: 'lv', slug: 'latvian', name: 'Latvian', nativeName: 'Latviešu', direction: 'ltr', script: 'Latn', wiktionary: 'lv', translation: 'lv', speechLocale: 'lv-LV' },
  { id: 'lt', slug: 'lithuanian', name: 'Lithuanian', nativeName: 'Lietuvių', direction: 'ltr', script: 'Latn', wiktionary: 'lt', translation: 'lt', speechLocale: 'lt-LT' },
  { id: 'lb', slug: 'luxembourgish', name: 'Luxembourgish', nativeName: 'Lëtzebuergesch', direction: 'ltr', script: 'Latn', wiktionary: 'lb', translation: 'lb', speechLocale: 'lb-LU' },
  { id: 'ms', slug: 'malay', name: 'Malay', nativeName: 'Bahasa Melayu', direction: 'ltr', script: 'Latn', wiktionary: 'ms', translation: 'ms', speechLocale: 'ms-MY' },
  { id: 'no', slug: 'norwegian', name: 'Norwegian', nativeName: 'Norsk', direction: 'ltr', script: 'Latn', wiktionary: 'no', wiktionaryHeading: 'Norwegian Bokmål', translation: 'no', speechLocale: 'nb-NO' },
  { id: 'fa', slug: 'persian', name: 'Persian', nativeName: 'فارسی', direction: 'rtl', script: 'Arab', wiktionary: 'fa', translation: 'fa', speechLocale: 'fa-IR' },
  { id: 'pl', slug: 'polish', name: 'Polish', nativeName: 'Polski', direction: 'ltr', script: 'Latn', wiktionary: 'pl', translation: 'pl', speechLocale: 'pl-PL' },
  { id: 'pt', slug: 'portuguese', name: 'Portuguese', nativeName: 'Português', direction: 'ltr', script: 'Latn', wiktionary: 'pt', translation: 'pt', speechLocale: 'pt-BR' },
  { id: 'ro', slug: 'romanian', name: 'Romanian', nativeName: 'Română', direction: 'ltr', script: 'Latn', wiktionary: 'ro', translation: 'ro', speechLocale: 'ro-RO' },
  { id: 'ru', slug: 'russian', name: 'Russian', nativeName: 'Русский', direction: 'ltr', script: 'Cyrl', wiktionary: 'ru', translation: 'ru', speechLocale: 'ru-RU' },
  { id: 'sr', slug: 'serbian', name: 'Serbian', nativeName: 'Српски', direction: 'ltr', script: 'Cyrl', wiktionary: 'sr', translation: 'sr', speechLocale: 'sr-RS' },
  { id: 'sk', slug: 'slovak', name: 'Slovak', nativeName: 'Slovenčina', direction: 'ltr', script: 'Latn', wiktionary: 'sk', translation: 'sk', speechLocale: 'sk-SK' },
  { id: 'sl', slug: 'slovenian', name: 'Slovenian', nativeName: 'Slovenščina', direction: 'ltr', script: 'Latn', wiktionary: 'sl', translation: 'sl', speechLocale: 'sl-SI' },
  { id: 'es', slug: 'spanish', name: 'Spanish', nativeName: 'Español', direction: 'ltr', script: 'Latn', wiktionary: 'es', translation: 'es', speechLocale: 'es-ES' },
  { id: 'sv', slug: 'swedish', name: 'Swedish', nativeName: 'Svenska', direction: 'ltr', script: 'Latn', wiktionary: 'sv', translation: 'sv', speechLocale: 'sv-SE' },
  { id: 'th', slug: 'thai', name: 'Thai', nativeName: 'ไทย', direction: 'ltr', script: 'Thai', wiktionary: 'th', translation: 'th', speechLocale: 'th-TH' },
  { id: 'tr', slug: 'turkish', name: 'Turkish', nativeName: 'Türkçe', direction: 'ltr', script: 'Latn', wiktionary: 'tr', translation: 'tr', speechLocale: 'tr-TR' },
  { id: 'uk', slug: 'ukrainian', name: 'Ukrainian', nativeName: 'Українська', direction: 'ltr', script: 'Cyrl', wiktionary: 'uk', translation: 'uk', speechLocale: 'uk-UA' },
  { id: 'vi', slug: 'vietnamese', name: 'Vietnamese', nativeName: 'Tiếng Việt', direction: 'ltr', script: 'Latn', wiktionary: 'vi', translation: 'vi', speechLocale: 'vi-VN' },
] as const satisfies readonly LanguageSeed[]

export type LanguageCode = (typeof languageSeeds)[number]['id']
export type TextDirection = LanguageSeed['direction']

export interface LanguageCapabilities {
  readonly lexical: 'wiktionary'
  readonly translation: 'configured-provider'
  readonly speech: 'browser-only'
}

export interface Language {
  readonly code: LanguageCode
  readonly slug: string
  readonly name: string
  readonly nativeName: string
  readonly direction: TextDirection
  readonly script: string
  readonly wiktionary: string
  readonly wiktionaryHeading: string
  readonly translation: string
  readonly speechLocale: string
  readonly capabilities: LanguageCapabilities
}

export interface LanguagePair {
  readonly source: LanguageCode
  readonly target: LanguageCode
}

export const LANGUAGES: readonly Language[] = Object.freeze(
  languageSeeds.map((seed): Language => {
    const { id, ...rest } = seed
    return Object.freeze({
      code: id,
      ...rest,
      wiktionaryHeading:
        'wiktionaryHeading' in rest && rest.wiktionaryHeading
          ? rest.wiktionaryHeading
          : rest.name,
      capabilities: Object.freeze({
        lexical: 'wiktionary' as const,
        translation: 'configured-provider' as const,
        speech: 'browser-only' as const,
      }),
    })
  }),
)

const languageByCode = new Map<string, Language>(LANGUAGES.map((language) => [language.code, language]))
const languageBySlug = new Map<string, Language>(LANGUAGES.map((language) => [language.slug, language]))

export const DEFAULT_PAIR: LanguagePair = Object.freeze({ source: 'en', target: 'de' })

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === 'string' && languageByCode.has(value)
}

export function getLanguage(code: string): Language | undefined {
  return languageByCode.get(code)
}

export function getLanguageBySlug(slug: string): Language | undefined {
  return languageBySlug.get(slug)
}

function requireLanguage(code: LanguageCode): Language {
  const language = languageByCode.get(code)
  if (!language) throw new Error(`Unknown language code: ${code}`)
  return language
}

export function isLanguagePair(value: unknown): value is LanguagePair {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { source?: unknown; target?: unknown }
  return (
    isLanguageCode(candidate.source) &&
    isLanguageCode(candidate.target) &&
    candidate.source !== candidate.target
  )
}

export function normalizeLanguagePair(value: unknown): LanguagePair | null {
  return isLanguagePair(value) ? { source: value.source, target: value.target } : null
}

export function pairToSlug(pair: LanguagePair): string {
  return `${requireLanguage(pair.source).slug}-${requireLanguage(pair.target).slug}`
}

export function parsePairSlug(slug: string): LanguagePair | null {
  const parts = slug.split('-')
  if (parts.length !== 2) return null
  const [sourceSlug, targetSlug] = parts
  if (!sourceSlug || !targetSlug) return null
  const source = languageBySlug.get(sourceSlug)
  const target = languageBySlug.get(targetSlug)
  if (!source || !target || source.code === target.code) return null
  return { source: source.code, target: target.code }
}

export function pairLabel(pair: LanguagePair): string {
  return `${requireLanguage(pair.source).name} → ${requireLanguage(pair.target).name}`
}

export function swapLanguagePair(pair: LanguagePair): LanguagePair {
  return { source: pair.target, target: pair.source }
}

export function withSourceLanguage(pair: LanguagePair, source: LanguageCode): LanguagePair {
  if (source === pair.source) return pair
  if (source === pair.target) return { source, target: pair.source }
  return { source, target: pair.target }
}

export function withTargetLanguage(pair: LanguagePair, target: LanguageCode): LanguagePair {
  if (target === pair.target) return pair
  if (target === pair.source) return { source: pair.target, target }
  return { source: pair.source, target }
}

export function listLanguagePairs(): LanguagePair[] {
  const pairs: LanguagePair[] = []
  for (const source of LANGUAGES) {
    for (const target of LANGUAGES) {
      if (source.code !== target.code) pairs.push({ source: source.code, target: target.code })
    }
  }
  return pairs
}
