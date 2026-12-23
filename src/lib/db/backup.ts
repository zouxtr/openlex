import { z } from 'zod'
import { isLanguageCode, type LanguageCode } from '../../data/languages'
import { ApiError } from '../api/errors'
import { DEFAULT_PREFERENCES, normalizePreferences } from './preferences'
import { listCollections, normalizeCollectionRecord } from './collections'
import { loadLocalProfile, normalizeLocalProfile } from './profile'
import { listSavedItems, normalizeSavedItemRecord } from './savedItems'
import { listLookupHistory, normalizeLookupHistoryRecord } from './lookupHistory'
import {
  listTranslationHistory,
  normalizeTranslationHistoryRecord,
} from './translationHistory'
import {
  localStoreDelete,
  localStoreGet,
  localStorePut,
} from './storage'
import type {
  LocalProfile,
  LookupHistoryRecord,
  Preferences,
  SavedCollection,
  SavedItemRecord,
  StoredPreferences,
  TranslationHistoryRecord,
} from './schema'

const languageCodeSchema = z.custom<LanguageCode>(
  (value) => isLanguageCode(value),
  { message: 'Unknown language code' },
)

const pairSchema = z
  .strictObject({
    source: languageCodeSchema,
    target: languageCodeSchema,
  })
  .refine((pair) => pair.source !== pair.target, 'Languages must be different')

const preferencesSchema = z.strictObject({
  theme: z.enum(['light', 'dark', 'system']),
  textSize: z.enum(['small', 'standard', 'large']),
  pair: pairSchema,
  railCollapsed: z.boolean(),
})

const timestampSchema = z.number().int().nonnegative()
const nonEmptyText = z.string().trim().min(1)
const safeUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => /^https?:\/\//i.test(value), 'Source links must use HTTP or HTTPS')

const profileSchema = z.strictObject({
  version: z.literal(1),
  displayName: z.string().trim().min(1).max(80),
  updatedAt: timestampSchema,
})

const collectionSchema = z.strictObject({
  id: nonEmptyText.max(120),
  name: z.string().trim().min(1).max(80),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

const savedItemSchema = z.strictObject({
  kind: z.enum(['sense', 'example', 'phrase']),
  term: nonEmptyText.max(400),
  language: languageCodeSchema,
  pair: pairSchema,
  partOfSpeech: nonEmptyText.max(200).optional(),
  senseId: nonEmptyText.max(300).optional(),
  text: nonEmptyText.max(100000),
  translation: nonEmptyText.max(100000).optional(),
  labels: z.array(nonEmptyText.max(200)).max(120),
  sourceUrl: safeUrlSchema,
  id: nonEmptyText,
  destinations: z.array(z.enum(['library', 'trainer'])).min(1).max(2),
  favorite: z.boolean(),
  tags: z.array(nonEmptyText.max(48)).max(24),
  note: z.string().max(2000),
  collectionId: z.string().max(120),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

const lookupHistorySchema = z.strictObject({
  id: nonEmptyText,
  term: nonEmptyText.max(200),
  language: languageCodeSchema,
  pair: pairSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})

const translationHistorySchema = z.strictObject({
  id: nonEmptyText,
  pair: pairSchema,
  sourceText: nonEmptyText,
  translatedText: nonEmptyText,
  providerId: nonEmptyText,
  providerLabel: nonEmptyText,
  providerAttributionName: nonEmptyText,
  chunkCount: timestampSchema,
  cachedChunks: timestampSchema,
  providerChunks: timestampSchema,
  sourceCharacters: timestampSchema,
  providerCharacters: timestampSchema,
  createdAt: timestampSchema,
})

const legacyBackupSchema = z.strictObject({
  format: z.literal('openlex-backup'),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  preferences: preferencesSchema,
})

export type OpenLexBackupV1 = z.infer<typeof legacyBackupSchema>

const backupSchema = z.strictObject({
  format: z.literal('openlex-backup'),
  version: z.literal(2),
  exportedAt: z.iso.datetime(),
  preferences: preferencesSchema,
  profile: profileSchema.nullable(),
  collections: z.array(collectionSchema),
  savedItems: z.array(savedItemSchema),
  lookupHistory: z.array(lookupHistorySchema),
  translationHistory: z.array(translationHistorySchema),
})

export interface LocalBackupData {
  readonly preferences: Preferences
  readonly profile: LocalProfile | null
  readonly collections: readonly SavedCollection[]
  readonly savedItems: readonly SavedItemRecord[]
  readonly lookupHistory: readonly LookupHistoryRecord[]
  readonly translationHistory: readonly TranslationHistoryRecord[]
}

export interface OpenLexBackupV2 extends LocalBackupData {
  readonly format: 'openlex-backup'
  readonly version: 2
  readonly exportedAt: string
}

function invalidBackup(message: string, cause?: unknown): ApiError {
  return new ApiError('invalid-request', message, {
    cause,
    code: 'invalid-backup',
  })
}

function assertUnique(values: readonly string[], label: string): void {
  const seen = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) {
      throw invalidBackup(`The backup contains duplicate ${label} identifiers.`)
    }
    seen.add(value)
  }
}

function normalizeBackupV2(input: z.infer<typeof backupSchema>): OpenLexBackupV2 {
  const profile = input.profile ? normalizeLocalProfile(input.profile) : null
  const collections = input.collections.map((collection) =>
    normalizeCollectionRecord(collection),
  )
  const savedItems = input.savedItems.map((item) => normalizeSavedItemRecord(item))
  const lookupHistory = input.lookupHistory.map((item) =>
    normalizeLookupHistoryRecord(item),
  )
  const translationHistory = input.translationHistory.map((item) =>
    normalizeTranslationHistoryRecord(item),
  )
  assertUnique(
    collections.map((collection) => collection.id),
    'collection',
  )
  assertUnique(
    collections.map((collection) => collection.name.toLocaleLowerCase()),
    'collection name',
  )
  assertUnique(
    savedItems.map((item) => item.id),
    'saved item',
  )
  assertUnique(
    lookupHistory.map((item) => item.id),
    'lookup history',
  )
  assertUnique(
    translationHistory.map((item) => item.id),
    'translation history',
  )
  return {
    format: 'openlex-backup',
    version: 2,
    exportedAt: input.exportedAt,
    preferences: input.preferences,
    profile,
    collections,
    savedItems,
    lookupHistory,
    translationHistory,
  }
}

export function createBackup(
  data: LocalBackupData,
  exportedAt = new Date().toISOString(),
): OpenLexBackupV2 {
  const result = backupSchema.safeParse({
    format: 'openlex-backup',
    version: 2,
    exportedAt,
    ...data,
  })
  if (!result.success) {
    throw invalidBackup(
      'Could not create a valid backup from local data.',
      result.error,
    )
  }
  return normalizeBackupV2(result.data)
}

export function serializeBackup(backup: OpenLexBackupV2): string {
  return JSON.stringify(backup, null, 2)
}

function parseBackupValue(value: unknown): OpenLexBackupV2 {
  if (typeof value !== 'object' || value === null) {
    throw invalidBackup('The backup file does not match a supported OpenLex backup format.')
  }
  const version = (value as { version?: unknown }).version
  if (version === 1) {
    const legacy = legacyBackupSchema.safeParse(value)
    if (!legacy.success) {
      throw invalidBackup(
        'The backup file does not match a supported OpenLex backup format.',
        legacy.error,
      )
    }
    return {
      format: 'openlex-backup',
      version: 2,
      exportedAt: legacy.data.exportedAt,
      preferences: legacy.data.preferences,
      profile: null,
      collections: [],
      savedItems: [],
      lookupHistory: [],
      translationHistory: [],
    }
  }
  const result = backupSchema.safeParse(value)
  if (!result.success) {
    throw invalidBackup(
      'The backup file does not match a supported OpenLex backup format.',
      result.error,
    )
  }
  return normalizeBackupV2(result.data)
}

export function parseBackup(input: string | unknown): OpenLexBackupV2 {
  let value = input
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input) as unknown
    } catch (error) {
      throw invalidBackup('The backup file is not valid JSON.', error)
    }
  }
  return parseBackupValue(value)
}

export function parseBackupJson(input: string): OpenLexBackupV2 {
  return parseBackup(input)
}

async function readStoredPreferences(): Promise<Preferences | undefined> {
  const stored = await localStoreGet<StoredPreferences>('preferences', 'current')
  if (!stored) return undefined
  return normalizePreferences(stored.value)
}

export async function createLocalBackup(
  exportedAt = new Date().toISOString(),
): Promise<OpenLexBackupV2> {
  const [preferences, profile, collections, savedItems, lookupHistory, translationHistory] =
    await Promise.all([
      readStoredPreferences().catch(() => undefined),
      loadLocalProfile(),
      listCollections(),
      listSavedItems(),
      listLookupHistory(),
      listTranslationHistory(),
    ])
  return createBackup(
    {
      preferences: preferences ?? DEFAULT_PREFERENCES,
      profile,
      collections,
      savedItems,
      lookupHistory,
      translationHistory,
    },
    exportedAt,
  )
}

export interface ImportConflictOption {
  readonly conflict?: 'skip' | 'replace'
}

export interface ImportCategoryCounts {
  readonly added: number
  readonly replaced: number
  readonly skipped: number
}

export interface ImportReport {
  readonly preferences: 'imported'
  readonly profile: 'imported' | 'cleared'
  readonly collections: ImportCategoryCounts
  readonly savedItems: ImportCategoryCounts
  readonly lookupHistory: ImportCategoryCounts
  readonly translationHistory: ImportCategoryCounts
  readonly conflicts: number
  readonly totalAdded: number
  readonly totalReplaced: number
  readonly totalSkipped: number
}

async function importRecords<T extends { readonly id: string }>(
  store: 'collections' | 'savedItems' | 'lookupHistory' | 'translationHistory',
  records: readonly T[],
  conflict: 'skip' | 'replace',
): Promise<ImportCategoryCounts> {
  let added = 0
  let replaced = 0
  let skipped = 0
  for (const record of records) {
    const existing = await localStoreGet<unknown>(store, record.id)
    if (existing === undefined) {
      await localStorePut(store, record.id, record)
      added += 1
    } else if (conflict === 'replace') {
      await localStorePut(store, record.id, record)
      replaced += 1
    } else {
      skipped += 1
    }
  }
  return { added, replaced, skipped }
}

export async function importLocalBackup(
  input: string | unknown,
  options: ImportConflictOption = {},
): Promise<ImportReport> {
  const conflict = options.conflict ?? 'skip'
  if (conflict !== 'skip' && conflict !== 'replace') {
    throw invalidBackup('The import conflict strategy is not supported.')
  }
  const backup = parseBackup(input)

  const existingCollections = await listCollections()
  const finalCollections = new Map(
    existingCollections.map((collection) => [collection.id, collection]),
  )
  for (const collection of backup.collections) {
    const existing = finalCollections.get(collection.id)
    if (!existing || conflict === 'replace') {
      finalCollections.set(collection.id, collection)
    }
  }
  const collectionNames = new Map<string, string>()
  for (const collection of finalCollections.values()) {
    const key = collection.name.toLocaleLowerCase()
    const previousId = collectionNames.get(key)
    if (previousId !== undefined && previousId !== collection.id) {
      throw invalidBackup(
        'The backup would create duplicate collection names; rename the conflicting collection first.',
      )
    }
    collectionNames.set(key, collection.id)
  }
  for (const item of backup.savedItems) {
    if (item.collectionId && !finalCollections.has(item.collectionId)) {
      throw invalidBackup(
        'The backup references a collection that is not included or already stored.',
      )
    }
  }

  await localStorePut<StoredPreferences>('preferences', 'current', {
    version: 1,
    value: backup.preferences,
  })
  if (backup.profile) {
    await localStorePut('profile', 'current', backup.profile)
  } else {
    await localStoreDelete('profile', 'current')
  }
  const collections = await importRecords('collections', backup.collections, conflict)
  const savedItems = await importRecords('savedItems', backup.savedItems, conflict)
  const lookupHistory = await importRecords(
    'lookupHistory',
    backup.lookupHistory,
    conflict,
  )
  const translationHistory = await importRecords(
    'translationHistory',
    backup.translationHistory,
    conflict,
  )
  const counts = [collections, savedItems, lookupHistory, translationHistory]
  const totalAdded = counts.reduce((sum, category) => sum + category.added, 0)
  const totalReplaced = counts.reduce((sum, category) => sum + category.replaced, 0)
  const totalSkipped = counts.reduce((sum, category) => sum + category.skipped, 0)

  return {
    preferences: 'imported',
    profile: backup.profile ? 'imported' : 'cleared',
    collections,
    savedItems,
    lookupHistory,
    translationHistory,
    conflicts: totalReplaced + totalSkipped,
    totalAdded,
    totalReplaced,
    totalSkipped,
  }
}
