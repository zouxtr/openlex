import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '../api/errors'
import {
  createBackup,
  createLocalBackup,
  importLocalBackup,
  parseBackup,
  parseBackupJson,
  serializeBackup,
  type LocalBackupInput,
} from './backup'
import { createCollection, listCollections } from './collections'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from './database'
import { clearLookupHistory, listLookupHistory, recordLookupHistory } from './lookupHistory'
import { loadPreferences, savePreferences } from './preferences'
import { loadLocalProfile, saveLocalProfile } from './profile'
import { clearApiCache, getApiCacheCount, putCachedResponse } from './responseCache'
import {
  buildSavedItemId,
  getSavedItemCount,
  listSavedItems,
  saveItemLocally,
  updateSavedItem,
} from './savedItems'
import {
  loadCustomProviderConfig,
  saveCustomProviderConfig,
} from './providerSettings'
import type {
  Preferences,
  SavedItemRecord,
  SavedItemSnapshot,
} from './schema'
import {
  createOrUpdateTrainerCard,
  createTrainerDeck,
  listTrainerCards,
  listTrainerDecks,
  listTrainerReviews,
  reviewTrainerCard,
} from './trainer'
import {
  listTranslationHistory,
  saveTranslationHistory,
} from './translationHistory'

const preferences: Preferences = {
  theme: 'dark',
  textSize: 'large',
  pair: { source: 'fr', target: 'de' },
  railCollapsed: false,
  dailyGoal: 25,
}

const snapshot: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1',
  text: 'house; building',
  translation: 'house',
  labels: ['architecture'],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

const emptyData: LocalBackupInput = {
  preferences,
  profile: null,
  collections: [],
  savedItems: [],
  lookupHistory: [],
  translationHistory: [],
}

function expectInvalidInput(callback: () => unknown): void {
  try {
    callback()
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'invalid-request' })
    return
  }
  throw new Error('Expected backup parsing to fail.')
}

function savedRecord(overrides: Partial<SavedItemRecord> = {}): SavedItemRecord {
  const base: SavedItemSnapshot = {
    ...snapshot,
    ...(overrides.kind !== undefined ? { kind: overrides.kind } : {}),
    ...(overrides.term !== undefined ? { term: overrides.term } : {}),
    ...(overrides.text !== undefined ? { text: overrides.text } : {}),
    ...(overrides.translation !== undefined ? { translation: overrides.translation } : {}),
    ...(overrides.partOfSpeech !== undefined
      ? { partOfSpeech: overrides.partOfSpeech }
      : {}),
    ...(overrides.senseId !== undefined ? { senseId: overrides.senseId } : {}),
  }
  return {
    ...base,
    id: buildSavedItemId(base),
    destinations: ['library', 'trainer'],
    favorite: false,
    tags: [],
    note: '',
    collectionId: '',
    createdAt: 1_000,
    updatedAt: 1_000,
    ...overrides,
  }
}

describe('OpenLex backup envelope', () => {
  it('round-trips version 3 data with only user-owned records', () => {
    const record = savedRecord()
    const backup = createBackup(
      {
        preferences,
        profile: { version: 1, displayName: 'Ada', updatedAt: 1_000 },
        collections: [
          { id: 'collection-1', name: 'Travel', createdAt: 1_000, updatedAt: 1_000 },
        ],
        savedItems: [{ ...record, collectionId: 'collection-1' }],
        lookupHistory: [
          {
            id: JSON.stringify(['de', 'en', 'Haus']),
            term: 'Haus',
            language: 'de',
            pair: { source: 'de', target: 'en' },
            createdAt: 1_000,
            updatedAt: 2_000,
          },
        ],
        translationHistory: [
          {
            id: JSON.stringify([
              3_000,
              'en',
              'de',
              'mymemory',
              'Hello.',
              'Hallo.',
            ]),
            pair: { source: 'en', target: 'de' },
            sourceText: 'Hello.',
            translatedText: 'Hallo.',
            providerId: 'mymemory',
            providerLabel: 'MyMemory',
            providerAttributionName: 'MyMemory',
            chunkCount: 1,
            cachedChunks: 0,
            providerChunks: 1,
            sourceCharacters: 6,
            providerCharacters: 6,
            createdAt: 3_000,
          },
        ],
      },
      '2026-12-17T00:00:00.000Z',
    )
    const text = serializeBackup(backup)
    expect(JSON.parse(text)).toEqual(backup)
    expect(parseBackup(text)).toEqual(backup)
    expect(parseBackupJson(text)).toEqual(backup)
    expect(parseBackup(backup)).toEqual(backup)
    const parsed = JSON.parse(text) as Record<string, unknown>
    expect(parsed).toMatchObject({
      format: 'openlex-backup',
      version: 3,
      exportedAt: '2026-12-17T00:00:00.000Z',
      trainerDecks: [],
      trainerCards: [],
      trainerReviews: [],
    })
    expect(text).not.toContain('apiKey')
    expect(text).not.toContain('endpoint')
    expect(text).not.toContain('secret')
    expect(Object.keys(parsed)).toEqual([
      'format',
      'version',
      'exportedAt',
      'preferences',
      'profile',
      'collections',
      'savedItems',
      'lookupHistory',
      'translationHistory',
      'trainerDecks',
      'trainerCards',
      'trainerReviews',
    ])
  })

  it('validates and upgrades legacy version 1 and version 2 backups explicitly', () => {
    const legacy = {
      format: 'openlex-backup',
      version: 1,
      exportedAt: '2026-12-17T00:00:00.000Z',
      preferences,
    }
    expect(parseBackup(legacy)).toEqual({
      format: 'openlex-backup',
      version: 3,
      exportedAt: legacy.exportedAt,
      preferences,
      profile: null,
      collections: [],
      savedItems: [],
      lookupHistory: [],
      translationHistory: [],
      trainerDecks: [],
      trainerCards: [],
      trainerReviews: [],
    })
    const legacyV2 = {
      format: 'openlex-backup',
      version: 2,
      exportedAt: '2026-12-18T00:00:00.000Z',
      preferences,
      profile: null,
      collections: [],
      savedItems: [savedRecord()],
      lookupHistory: [],
      translationHistory: [],
    }
    expect(parseBackup(legacyV2)).toMatchObject({
      version: 3,
      savedItems: [savedRecord()],
      trainerDecks: [],
      trainerCards: [],
      trainerReviews: [],
    })
    const { dailyGoal: _omitted, ...legacyPreferences } = preferences
    expect(parseBackup({ ...legacy, preferences: legacyPreferences }).preferences).toEqual({
      ...legacyPreferences,
      dailyGoal: 20,
    })
    expectInvalidInput(() => parseBackup({ ...legacy, extra: true }))
    expectInvalidInput(() => parseBackup({ ...legacy, version: 99 }))
  })

  it('rejects invalid JSON and unsupported or malformed shapes', () => {
    expectInvalidInput(() => parseBackup('{not json'))
    expectInvalidInput(() => parseBackup(null))

    const valid = createBackup(emptyData, '2026-12-17T00:00:00.000Z')
    const checks: unknown[] = [
      { ...valid, version: 4 },
      { ...valid, version: undefined },
      { ...valid, unexpected: true },
      { ...valid, format: 'other' },
      { ...valid, exportedAt: 'yesterday' },
      { ...valid, preferences: { ...preferences, unexpected: 'field' } },
      { ...valid, preferences: { ...preferences, theme: 'neon' } },
      { ...valid, preferences: { ...preferences, textSize: 'huge' } },
      { ...valid, preferences: { ...preferences, pair: { source: 'fr', target: 'fr' } } },
      { ...valid, preferences: { ...preferences, pair: { source: 'unknown', target: 'de' } } },
      { ...valid, preferences: { ...preferences, dailyGoal: 0 } },
      { ...valid, preferences: { ...preferences, dailyGoal: 501 } },
      { ...valid, preferences: { ...preferences, dailyGoal: 1.5 } },
      { ...valid, preferences: { ...preferences, dailyGoal: '20' } },
      {
        ...valid,
        savedItems: [{ ...savedRecord(), sourceUrl: 'javascript:alert(1)' }],
      },
      {
        ...valid,
        savedItems: [
          {
            ...savedRecord(),
            audio: [{ url: 'https://example.test/untrusted.mp3' }],
          },
        ],
      },
      {
        ...valid,
        savedItems: [{ ...savedRecord(), id: 'wrong-id' }],
      },
      {
        ...valid,
        savedItems: [savedRecord(), { ...savedRecord(), note: 'same snapshot' }],
      },
      {
        ...valid,
        collections: [
          { id: 'a', name: 'Travel', createdAt: 1, updatedAt: 1 },
          { id: 'b', name: 'travel', createdAt: 1, updatedAt: 1 },
        ],
      },
      {
        ...valid,
        lookupHistory: [
          {
            id: 'wrong',
            term: 'Haus',
            language: 'de',
            pair: { source: 'de', target: 'en' },
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
      {
        ...valid,
        translationHistory: [
          {
            id: 'wrong',
            pair: { source: 'en', target: 'de' },
            sourceText: 'Hello.',
            translatedText: 'Hallo.',
            providerId: 'mymemory',
            providerLabel: 'MyMemory',
            providerAttributionName: 'MyMemory',
            chunkCount: 1,
            cachedChunks: 0,
            providerChunks: 1,
            sourceCharacters: 6,
            providerCharacters: 6,
            createdAt: 1,
          },
        ],
      },
    ]
    for (const candidate of checks) {
      expectInvalidInput(() => parseBackup(candidate))
    }
  })
})

describe('local backup export and import', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('exports preferences, profile, library records and history without secrets or cache', async () => {
    await savePreferences(preferences)
    await saveLocalProfile({ displayName: ' Ada ' }, 1_000)
    const collection = await createCollection({ name: 'Travel' }, 2_000)
    await saveItemLocally(snapshot, 3_000)
    await recordLookupHistory(
      { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
      4_000,
    )
    await saveTranslationHistory(
      {
        pair: { source: 'en', target: 'de' },
        sourceText: 'Hello.',
        translatedText: 'Hallo.',
        providerId: 'mymemory',
        providerLabel: 'MyMemory',
        providerAttributionName: 'MyMemory',
        chunkCount: 1,
        cachedChunks: 0,
        providerChunks: 1,
        sourceCharacters: 6,
        providerCharacters: 6,
      },
      5_000,
    )
    await saveCustomProviderConfig({
      endpoint: 'https://translate.example/api',
      apiKey: 'very-secret-key',
    })
    await putCachedResponse(
      {
        provider: 'wiktionary',
        category: 'entry',
        sourceLanguage: 'de',
        input: 'Haus',
      },
      { title: 'Haus' },
      { now: 6_000 },
    )

    const backup = await createLocalBackup('2026-12-20T00:00:00.000Z')
    expect(backup.version).toBe(3)
    expect(backup.preferences).toEqual(preferences)
    expect(backup.profile).toMatchObject({ displayName: 'Ada' })
    expect(backup.collections).toEqual([collection])
    expect(backup.savedItems).toHaveLength(1)
    expect(backup.savedItems[0]).toMatchObject({
      ...snapshot,
      favorite: false,
      tags: [],
      note: '',
    })
    expect(backup.lookupHistory).toHaveLength(1)
    expect(backup.translationHistory).toHaveLength(1)

    const text = serializeBackup(backup)
    expect(text).not.toContain('very-secret-key')
    expect(text).not.toContain('translate.example')
    expect(text).not.toContain('providerSettings')
    expect(text).not.toContain('apiCache')
    expect(parseBackup(text)).toEqual(backup)
    await expect(loadCustomProviderConfig()).resolves.toMatchObject({
      endpoint: 'https://translate.example/api',
      apiKey: 'very-secret-key',
    })
  })

  it('reports added, skipped and replaced conflicts explicitly', async () => {
    const backup = createBackup(
      {
        preferences,
        profile: { version: 1, displayName: 'Backup name', updatedAt: 1_000 },
        collections: [
          { id: 'collection-1', name: 'Backup collection', createdAt: 1_000, updatedAt: 1_000 },
        ],
        savedItems: [savedRecord({ note: 'backup note' })],
        lookupHistory: [
          {
            id: JSON.stringify(['de', 'en', 'Haus']),
            term: 'Haus',
            language: 'de',
            pair: { source: 'de', target: 'en' },
            createdAt: 1_000,
            updatedAt: 2_000,
          },
        ],
      translationHistory: [],
      },
      '2026-12-20T00:00:00.000Z',
    )

    const skipped = await importLocalBackup(serializeBackup(backup), {
      conflict: 'skip',
    })
    expect(skipped).toMatchObject({
      preferences: 'imported',
      profile: 'imported',
      collections: { added: 1, replaced: 0, skipped: 0 },
      savedItems: { added: 1, replaced: 0, skipped: 0 },
      lookupHistory: { added: 1, replaced: 0, skipped: 0 },
      totalAdded: 3,
      totalReplaced: 0,
      totalSkipped: 0,
    })
    expect((await loadLocalProfile())?.displayName).toBe('Backup name')
    expect(await loadPreferences()).toEqual(preferences)
    expect(await listCollections()).toHaveLength(1)
    expect((await listSavedItems())[0]!.note).toBe('backup note')
    expect((await listLookupHistory())[0]!.updatedAt).toBe(2_000)

    await saveLocalProfile({ displayName: 'Current name' }, 3_000)
    await updateSavedItem(savedRecord().id, { note: 'current note' }, 3_000)
    await importLocalBackup(serializeBackup(backup), { conflict: 'skip' })
    expect(await listCollections()).toHaveLength(1)
    expect((await listSavedItems())[0]!.note).toBe('current note')

    const replaceBackup = createBackup(
      {
        ...emptyData,
        preferences: { ...preferences, theme: 'light' },
        collections: [
          { id: 'collection-1', name: 'Replaced collection', createdAt: 4_000, updatedAt: 4_000 },
        ],
        savedItems: [savedRecord({ note: 'replacement note', updatedAt: 4_000 })],
        lookupHistory: [],
      },
      '2026-12-21T00:00:00.000Z',
    )
    const replaced = await importLocalBackup(serializeBackup(replaceBackup), {
      conflict: 'replace',
    })
    expect(replaced).toMatchObject({
      preferences: 'imported',
      profile: 'cleared',
      collections: { added: 0, replaced: 1, skipped: 0 },
      savedItems: { added: 0, replaced: 1, skipped: 0 },
      lookupHistory: { added: 0, replaced: 0, skipped: 0 },
      totalAdded: 0,
      totalReplaced: 2,
      totalSkipped: 0,
      conflicts: 2,
    })
    expect(await loadLocalProfile()).toBeNull()
    expect(await loadPreferences()).toMatchObject({ theme: 'light' })
    expect((await listCollections())[0]!.name).toBe('Replaced collection')
    expect((await listSavedItems())[0]!.note).toBe('replacement note')
  })

  it('skips existing records on conflict and reports counts', async () => {
    await savePreferences(preferences)
    const collection = await createCollection({ name: 'Current collection' }, 1_000)
    const saved = await saveItemLocally(snapshot, 2_000)
    await saveLocalProfile({ displayName: 'Current profile' }, 2_000)
    const backup = createBackup(
      {
        preferences: { ...preferences, theme: 'light' },
        profile: { version: 1, displayName: 'Incoming profile', updatedAt: 9_000 },
        collections: [
          { ...collection, name: 'Incoming collection', updatedAt: 9_000 },
          { id: 'collection-new', name: 'New collection', createdAt: 9_000, updatedAt: 9_000 },
        ],
        savedItems: [
          { ...saved.record, note: 'Incoming note', updatedAt: 9_000 },
          savedRecord({
            term: 'gehen',
            text: 'to go',
            createdAt: 9_000,
            updatedAt: 9_000,
          }),
        ],
        lookupHistory: [],
        translationHistory: [],
      },
      '2026-12-20T00:00:00.000Z',
    )
    const report = await importLocalBackup(serializeBackup(backup), { conflict: 'skip' })
    expect(report).toMatchObject({
      preferences: 'imported',
      profile: 'imported',
      collections: { added: 1, replaced: 0, skipped: 1 },
      savedItems: { added: 1, replaced: 0, skipped: 1 },
      totalAdded: 2,
      totalReplaced: 0,
      totalSkipped: 2,
      conflicts: 2,
    })
    expect(await loadPreferences()).toMatchObject({ theme: 'light' })
    expect((await loadLocalProfile())?.displayName).toBe('Incoming profile')
    expect((await listCollections()).map((entry) => entry.name).sort()).toEqual([
      'Current collection',
      'New collection',
    ])
    expect((await listSavedItems())[0]!.note).toBe('')
    expect(await getSavedItemCount()).toBe(2)
  })

  it('leaves existing data intact when validation fails before any write', async () => {
    await savePreferences(preferences)
    await saveLocalProfile({ displayName: 'Keep me' }, 1_000)
    await createCollection({ name: 'Keep collection' }, 1_000)
    await saveItemLocally(snapshot, 1_000)
    await recordLookupHistory(
      { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
      1_000,
    )
    await saveTranslationHistory(
      {
        pair: { source: 'en', target: 'de' },
        sourceText: 'Hello.',
        translatedText: 'Hallo.',
        providerId: 'mymemory',
        providerLabel: 'MyMemory',
        providerAttributionName: 'MyMemory',
        chunkCount: 1,
        cachedChunks: 0,
        providerChunks: 1,
        sourceCharacters: 6,
        providerCharacters: 6,
      },
      1_000,
    )
    await saveCustomProviderConfig({
      endpoint: 'https://translate.example/api',
      apiKey: 'secret-key',
    })
    await putCachedResponse(
      {
        provider: 'wiktionary',
        category: 'entry',
        sourceLanguage: 'de',
        input: 'Haus',
      },
      { title: 'Haus' },
      { now: 1_000 },
    )

    const before = {
      preferences: await loadPreferences(),
      profile: await loadLocalProfile(),
      collections: await listCollections(),
      saved: await listSavedItems(),
      lookups: await listLookupHistory(),
      translations: await listTranslationHistory(),
      cacheCount: await getApiCacheCount(),
    }

    const invalidFiles = [
      '{not json',
      JSON.stringify({ format: 'openlex-backup', version: 2 }),
      JSON.stringify({
        ...createBackup(
          {
            ...emptyData,
            preferences: { ...preferences, theme: 'light' },
            savedItems: [savedRecord()],
          },
          '2026-12-20T00:00:00.000Z',
        ),
        savedItems: [
          savedRecord({
            collectionId: 'missing-collection',
          }),
        ],
      }),
      JSON.stringify({
        ...createBackup(
          {
            ...emptyData,
            collections: [
              { id: 'other-id', name: 'Keep collection', createdAt: 2_000, updatedAt: 2_000 },
            ],
          },
          '2026-12-20T00:00:00.000Z',
        ),
      }),
    ]
    for (const file of invalidFiles) {
      await expect(importLocalBackup(file, { conflict: 'skip' })).rejects.toBeInstanceOf(
        ApiError,
      )
    }

    expect(await loadPreferences()).toEqual(before.preferences)
    expect(await loadLocalProfile()).toEqual(before.profile)
    expect(await listCollections()).toEqual(before.collections)
    expect(await listSavedItems()).toEqual(before.saved)
    expect(await listLookupHistory()).toEqual(before.lookups)
    expect(await listTranslationHistory()).toEqual(before.translations)
    expect(await getApiCacheCount()).toBe(before.cacheCount)
    await expect(loadCustomProviderConfig()).resolves.toMatchObject({
      endpoint: 'https://translate.example/api',
      apiKey: 'secret-key',
    })
  })

  it('round-trips trainer decks, cards and reviews and avoids duplicate cards on repeated imports', async () => {
    const deck = await createTrainerDeck({ name: 'Travel' }, 1_000)
    const created = await createOrUpdateTrainerCard(
      {
        ...snapshot,
        audio: [
          {
            url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/De-Haus.ogg',
            mimeType: 'audio/ogg',
          },
        ],
      },
      { deckId: deck.id, now: 2_000 },
    )
    const reviewed = await reviewTrainerCard(
      created.card.id,
      { rating: 'good', mode: 'typed', correct: true },
      3_000,
    )

    const backup = await createLocalBackup('2026-12-20T00:00:00.000Z')
    expect(backup.version).toBe(3)
    expect(backup.trainerDecks).toEqual([deck])
    expect(backup.trainerCards).toEqual([reviewed.card])
    expect(backup.trainerReviews).toEqual([reviewed.review])
    const text = serializeBackup(backup)
    expect(parseBackup(text)).toEqual(backup)

    await deleteOpenLexDatabase()
    const firstImport = await importLocalBackup(text, { conflict: 'skip' })
    expect(firstImport).toMatchObject({
      trainerDecks: { added: 1, replaced: 0, skipped: 0 },
      trainerCards: { added: 1, replaced: 0, skipped: 0 },
      trainerReviews: { added: 1, replaced: 0, skipped: 0 },
      totalAdded: 3,
    })
    expect(await listTrainerDecks()).toEqual([deck])
    expect(await listTrainerCards()).toEqual([reviewed.card])
    expect(await listTrainerReviews()).toEqual([reviewed.review])

    const repeated = await importLocalBackup(text, { conflict: 'skip' })
    expect(repeated).toMatchObject({
      trainerDecks: { added: 0, replaced: 0, skipped: 1 },
      trainerCards: { added: 0, replaced: 0, skipped: 1 },
      trainerReviews: { added: 0, replaced: 0, skipped: 1 },
      totalAdded: 0,
      totalSkipped: 3,
    })
    expect(await listTrainerCards()).toHaveLength(1)

    const replaced = await importLocalBackup(text, { conflict: 'replace' })
    expect(replaced.trainerCards).toEqual({ added: 0, replaced: 1, skipped: 0 })
    expect(await listTrainerCards()).toHaveLength(1)
  })

  it('rejects trainer backups with missing deck references or conflicting deck names before writes', async () => {
    const deck = await createTrainerDeck({ name: 'Travel' }, 1_000)
    const created = await createOrUpdateTrainerCard(snapshot, {
      deckId: deck.id,
      now: 2_000,
    })
    expectInvalidInput(() =>
      createBackup(
        {
          ...emptyData,
          trainerCards: [created.card],
        },
        '2026-12-20T00:00:00.000Z',
      ),
    )
    expectInvalidInput(() => parseBackup({
      ...createBackup(
        {
          ...emptyData,
          trainerDecks: [deck],
          trainerCards: [created.card],
        },
        '2026-12-20T00:00:00.000Z',
      ),
      trainerCards: [{ ...created.card, audio: [{ url: 'https://example.test/a.mp3' }] }],
    }))

    await deleteOpenLexDatabase()
    await createTrainerDeck({ name: 'taken' }, 1_000)
    const conflicting = createBackup(
      {
        ...emptyData,
        trainerDecks: [
          { id: 'other-deck', name: 'Taken', createdAt: 2_000, updatedAt: 2_000 },
        ],
      },
      '2026-12-20T00:00:00.000Z',
    )
    await expect(
      importLocalBackup(serializeBackup(conflicting), { conflict: 'skip' }),
    ).rejects.toMatchObject({ kind: 'invalid-request' })
    expect((await listTrainerDecks()).map((entry) => entry.name)).toEqual(['taken'])
  })

  it('clears only history when requested separately from cache and saved data', async () => {
    await savePreferences(preferences)
    await saveItemLocally(snapshot, 1_000)
    await recordLookupHistory(
      { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
      1_000,
    )
    await putCachedResponse(
      {
        provider: 'wiktionary',
        category: 'entry',
        sourceLanguage: 'de',
        input: 'Haus',
      },
      { title: 'Haus' },
      { now: 1_000 },
    )
    await expect(clearLookupHistory()).resolves.toBe(1)
    expect(await listLookupHistory()).toEqual([])
    expect(await getSavedItemCount()).toBe(1)
    expect(await getApiCacheCount()).toBe(1)
    expect(await loadPreferences()).toEqual(preferences)
    await expect(clearApiCache()).resolves.toBe(1)
    expect(await getApiCacheCount()).toBe(0)
  })
})
