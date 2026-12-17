import { z } from 'zod'
import { isLanguageCode, type LanguageCode } from '../../data/languages'
import { isTrustedWikimediaMediaUrl } from './sanitize'

const nonEmptyText = z.string().trim().min(1)
const labelList = z.array(nonEmptyText)

const languageCodeSchema = z.custom<LanguageCode>(
  (value) => isLanguageCode(value),
  { message: 'Unknown language code' },
)

const mediaReferenceSchema = z
  .strictObject({
    kind: z.enum(['audio', 'image']),
    url: z
      .url()
      .refine(
        (value) => isTrustedWikimediaMediaUrl(value),
        'Media must come from a trusted Wikimedia host over HTTPS',
      ),
    title: nonEmptyText.optional(),
    mimeType: nonEmptyText.optional(),
    provider: nonEmptyText.optional(),
  })

const pronunciationSchema = z
  .strictObject({
    ipa: nonEmptyText.optional(),
    labels: labelList,
    audio: z.array(mediaReferenceSchema),
  })
  .refine(
    (value) => value.ipa !== undefined || value.audio.length > 0,
    'A pronunciation needs IPA text or audio',
  )

const exampleSchema = z.strictObject({
  text: nonEmptyText,
  translation: nonEmptyText.optional(),
  labels: labelList,
  reference: nonEmptyText.optional(),
})

const translationSchema = z.strictObject({
  language: languageCodeSchema,
  terms: z.array(nonEmptyText).min(1),
  labels: labelList,
  note: nonEmptyText.optional(),
  source: z.literal('dictionary'),
})

const translationGroupSchema = z.strictObject({
  gloss: nonEmptyText,
  translations: z.array(translationSchema).min(1),
  senseId: nonEmptyText.optional(),
})

const fallbackSectionSchema = z.strictObject({
  title: nonEmptyText,
  text: z.array(nonEmptyText).min(1),
})

const relationTypeSchema = z.enum([
  'synonym',
  'antonym',
  'hypernym',
  'hyponym',
  'derived',
  'related',
  'see-also',
])

const relationSchema = z.strictObject({
  type: relationTypeSchema,
  target: nonEmptyText,
  language: languageCodeSchema.optional(),
  labels: labelList,
})

const senseSchema = z.strictObject({
  id: nonEmptyText,
  definition: nonEmptyText,
  labels: labelList,
  examples: z.array(exampleSchema),
  synonyms: z.array(nonEmptyText),
  antonyms: z.array(nonEmptyText),
  translations: z.array(translationSchema),
})

const partOfSpeechSchema = z.strictObject({
  name: nonEmptyText,
  gender: nonEmptyText.optional(),
  number: nonEmptyText.optional(),
  senses: z.array(senseSchema),
  relations: z.array(relationSchema),
  phrases: z.array(exampleSchema),
  derivedTerms: z.array(nonEmptyText),
  usageNotes: z.array(nonEmptyText),
  translationGroups: z.array(translationGroupSchema),
})

const inflectionCellSchema = z.strictObject({
  text: z.string().trim(),
  header: z.boolean(),
  colspan: z.number().int().min(1).max(50),
  rowspan: z.number().int().min(1).max(50),
})

const inflectionRowSchema = z.strictObject({
  cells: z.array(inflectionCellSchema).min(1),
})

const inflectionTableSchema = z.strictObject({
  caption: nonEmptyText.optional(),
  labels: labelList,
  rows: z.array(inflectionRowSchema).min(1),
})

const inflectionSectionSchema = z.strictObject({
  title: nonEmptyText,
  tables: z.array(inflectionTableSchema),
  forms: z.array(nonEmptyText),
  lemma: nonEmptyText.optional(),
})

const sourceSchema = z.strictObject({
  provider: z.literal('wiktionary'),
  pageTitle: nonEmptyText,
  revisionId: z.number().int().positive().optional(),
  url: z.url(),
  retrievedAt: z.iso.datetime().optional(),
  license: nonEmptyText,
})

const formOfSchema = z.strictObject({
  lemma: nonEmptyText,
  forms: z.array(nonEmptyText),
})

export const lexicalEntrySchema = z.strictObject({
  title: nonEmptyText,
  language: languageCodeSchema,
  script: nonEmptyText,
  direction: z.enum(['ltr', 'rtl']),
  source: sourceSchema,
  pronunciations: z.array(pronunciationSchema),
  etymology: z.array(nonEmptyText),
  partsOfSpeech: z.array(partOfSpeechSchema),
  inflections: z.array(inflectionSectionSchema),
  relations: z.array(relationSchema),
  phrases: z.array(exampleSchema),
  derivedTerms: z.array(nonEmptyText),
  formOf: formOfSchema.optional(),
  translationSubpage: nonEmptyText.optional(),
  fallbackSections: z.array(fallbackSectionSchema).optional(),
})

export type MediaReference = z.infer<typeof mediaReferenceSchema>
export type Pronunciation = z.infer<typeof pronunciationSchema>
export type LexicalExample = z.infer<typeof exampleSchema>
export type LexicalTranslation = z.infer<typeof translationSchema>
export type TranslationGlossGroup = z.infer<typeof translationGroupSchema>
export type FallbackSection = z.infer<typeof fallbackSectionSchema>
export type LexicalRelation = z.infer<typeof relationSchema>
export type LexicalRelationType = z.infer<typeof relationTypeSchema>
export type LexicalSense = z.infer<typeof senseSchema>
export type LexicalPartOfSpeech = z.infer<typeof partOfSpeechSchema>
export type InflectionCell = z.infer<typeof inflectionCellSchema>
export type InflectionRow = z.infer<typeof inflectionRowSchema>
export type InflectionTable = z.infer<typeof inflectionTableSchema>
export type InflectionSection = z.infer<typeof inflectionSectionSchema>
export type LexicalSource = z.infer<typeof sourceSchema>
export type FormOf = z.infer<typeof formOfSchema>
export type NormalizedLexicalEntry = z.infer<typeof lexicalEntrySchema>

export function parseLexicalEntry(input: unknown): NormalizedLexicalEntry {
  return lexicalEntrySchema.parse(input)
}
