import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/errors'
import {
  createCollection,
  deleteCollection,
  listCollections,
  renameCollection,
} from './collections'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from './database'
import {
  clearHistoryData,
  clearAllLocalData,
  clearCacheData,
  getLocalDataSummary,
} from './localData'
import {
  buildLookupHistoryId,
  clearLookupHistory,
  deleteLookupHistory,
  getLookupHistory,
  listLookupHistory,
  normalizeLookupHistoryInput,
  recordLookupHistory,
} from './lookupHistory'
import {
  isMemoryStorageFallbackActive,
  resetMemoryStorage,
} from './memoryStorage'
import { savePreferences } from './preferences'
import {
  clearLocalProfile,
  loadLocalProfile,
  normalizeProfileName,
  saveLocalProfile,
} from './profile'
import { saveCustomProviderConfig } from './providerSettings'
import { clearApiCache, getApiCacheCount, putCachedResponse } from './responseCache'
import {
  buildSavedItemId,
  deleteSavedItem,
  filterSavedItems,
  getSavedItem,
  listSavedItems,
  saveItemLocally,
  updateSavedItem,
} from './savedItems'
import type { SavedItemSnapshot } from './schema'
import {
  createOrUpdateTrainerCard,
  createTrainerDeck,
} from './trainer'
import {
  clearTranslationHistory,
  listTranslationHistory,
  saveTranslationHistory,
} from './translationHistory'

const SNAPSHOT: SavedItemSnapshot = {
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

const SECOND_SNAPSHOT: SavedItemSnapshot = {
  ...SNAPSHOT,
  kind: 'example',
  senseId: 'sense-1-example-1',
  text: 'Das Haus ist groß.',
  translation: 'The house is big.',
  labels: [],
}

function translationInput() {
  return {
    pair: { source: 'en', target: 'de' } as const,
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
  }
}

describe('local profile and preferences', () => {
  beforeEach(async () => {
    vi.unstubAllGlobals()
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
    resetMemoryStorage()
  })

  it('stores an optional trimmed local profile and removes it without touching preferences', async () => {
    await expect(loadLocalProfile()).resolves.toBeNull()
    await savePreferences({
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'de' },
      railCollapsed: false,
    })

    await expect(
      saveLocalProfile({ displayName: '  Ada   Lovelace  ' }, 1_000),
    ).resolves.toEqual({
      version: 1,
      displayName: 'Ada Lovelace',
      updatedAt: 1_000,
    })
    await expect(loadLocalProfile()).resolves.toMatchObject({
      displayName: 'Ada Lovelace',
    })

    await clearLocalProfile()
    await expect(loadLocalProfile()).resolves.toBeNull()
    await expect(getLocalDataSummary()).resolves.toMatchObject({
      hasPreferences: true,
      hasProfile: false,
    })
  })

  it('rejects empty or overlong profile names and unsupported fields', async () => {
    expect(normalizeProfileName('  Grace   Hopper ')).toBe('Grace Hopper')
    await expect(saveLocalProfile({ displayName: '   ' })).rejects.toBeInstanceOf(ApiError)
    await expect(
      saveLocalProfile({ displayName: 'x'.repeat(81) }),
    ).rejects.toBeInstanceOf(ApiError)
    await expect(
      saveLocalProfile({ displayName: 'Ada', email: 'ada@example.test' }),
    ).rejects.toBeInstanceOf(ApiError)
  })
})

describe('saved items and collections', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('creates, renames, filters and deletes collections while keeping saved words', async () => {
    const travel = await createCollection({ name: ' Travel ' }, 1_000)
    expect(travel).toMatchObject({ name: 'Travel', createdAt: 1_000, updatedAt: 1_000 })
    await expect(createCollection({ name: 'travel' })).rejects.toBeInstanceOf(ApiError)
    await expect(createCollection({ name: ' ' })).rejects.toBeInstanceOf(ApiError)
    await expect(
      createCollection({ name: 'Work', id: 'injected' }),
    ).rejects.toBeInstanceOf(ApiError)

    const work = await createCollection({ name: 'Work' }, 2_000)
    await expect(renameCollection(work.id, { name: 'travel' })).rejects.toBeInstanceOf(
      ApiError,
    )
    const renamed = await renameCollection(work.id, { name: ' Office ' }, 3_000)
    expect(renamed).toMatchObject({ id: work.id, name: 'Office', updatedAt: 3_000 })
    expect((await listCollections()).map((entry) => entry.name)).toEqual([
      'Office',
      'Travel',
    ])

    const saved = await saveItemLocally(SNAPSHOT, 4_000)
    await updateSavedItem(saved.record.id, { collectionId: travel.id }, 5_000)
    await expect(deleteCollection(travel.id)).resolves.toBe(true)
    await expect(deleteCollection(travel.id)).resolves.toBe(false)
    expect(await getSavedItem(saved.record.id)).toMatchObject({
      collectionId: '',
      text: SNAPSHOT.text,
    })
    expect(await listCollections()).toHaveLength(1)
  })

  it('edits favorite, tags, note and collection and filters saved items', async () => {
    const travel = await createCollection({ name: 'Travel' }, 1_000)
    const first = await saveItemLocally(SNAPSHOT, 2_000)
    const second = await saveItemLocally(SECOND_SNAPSHOT, 3_000)

    const updated = await updateSavedItem(
      first.record.id,
      {
        favorite: true,
        tags: [' irregular ', 'Travel', 'travel'],
        note: '  Remember the plural.  ',
        collectionId: travel.id,
      },
      4_000,
    )
    expect(updated).toMatchObject({
      favorite: true,
      tags: ['irregular', 'Travel'],
      note: 'Remember the plural.',
      collectionId: travel.id,
      updatedAt: 4_000,
    })

    const all = await listSavedItems()
    expect(all.map((item) => item.id)).toEqual([first.record.id, second.record.id])
    expect(filterSavedItems(all, { query: 'plural' })).toHaveLength(1)
    expect(filterSavedItems(all, { query: 'das haus' })).toHaveLength(1)
    expect(filterSavedItems(all, { kind: 'example' })).toEqual([second.record])
    expect(filterSavedItems(all, { favoriteOnly: true })).toEqual([updated])
    expect(filterSavedItems(all, { collectionId: travel.id })).toEqual([updated])
    expect(filterSavedItems(all, { tag: 'TRAVEL' })).toEqual([updated])
    expect(filterSavedItems(all, { query: 'missing' })).toEqual([])

    await expect(deleteSavedItem(second.record.id)).resolves.toBe(true)
    await expect(deleteSavedItem(second.record.id)).resolves.toBe(false)
    expect(await listSavedItems()).toHaveLength(1)
    expect(await getSavedItem(buildSavedItemId(SECOND_SNAPSHOT))).toBeUndefined()
  })

  it('rejects unsupported edit fields and invalid values', async () => {
    const saved = await saveItemLocally(SNAPSHOT, 1_000)
    await expect(
      updateSavedItem(saved.record.id, { text: 'overwrite snapshot' } as never),
    ).rejects.toBeInstanceOf(ApiError)
    await expect(
      updateSavedItem(saved.record.id, { favorite: 'yes' } as never),
    ).rejects.toBeInstanceOf(ApiError)
    await expect(
      updateSavedItem(saved.record.id, { note: 'x'.repeat(2001) }),
    ).rejects.toBeInstanceOf(ApiError)
    await expect(updateSavedItem('missing', { favorite: true })).rejects.toMatchObject({
      kind: 'not-found',
    })
  })
})

describe('lookup history', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('records successful lookups once per pair and term and refreshes timestamps', async () => {
    const input = {
      term: ' Haus ',
      language: 'de' as const,
      pair: { source: 'de' as const, target: 'en' as const },
    }
    const first = await recordLookupHistory(input, 1_000)
    expect(first).toMatchObject({
      id: buildLookupHistoryId({
        term: 'Haus',
        language: 'de',
        pair: { source: 'de', target: 'en' },
      }),
      term: 'Haus',
      language: 'de',
      createdAt: 1_000,
      updatedAt: 1_000,
    })
    const second = await recordLookupHistory(input, 2_000)
    expect(second).toMatchObject({ createdAt: 1_000, updatedAt: 2_000 })
    await expect(listLookupHistory()).resolves.toEqual([second])

    const otherPair = await recordLookupHistory(
      {
        term: 'Haus',
        language: 'de',
        pair: { source: 'de', target: 'fr' },
      },
      3_000,
    )
    await expect(listLookupHistory()).resolves.toEqual([otherPair, second])
    expect(await getLookupHistory(second.id)).toEqual(second)

    await expect(deleteLookupHistory(second.id)).resolves.toBe(true)
    await expect(deleteLookupHistory(second.id)).resolves.toBe(false)
    await expect(clearLookupHistory()).resolves.toBe(1)
    await expect(listLookupHistory()).resolves.toEqual([])
  })

  it('validates terms, languages and source-pair agreement', () => {
    expect(() => normalizeLookupHistoryInput({ term: ' ', language: 'de', pair: { source: 'de', target: 'en' } })).toThrow(ApiError)
    expect(() => normalizeLookupHistoryInput({ term: 'Haus', language: 'xx', pair: { source: 'de', target: 'en' } })).toThrow(ApiError)
    expect(() => normalizeLookupHistoryInput({ term: 'Haus', language: 'fr', pair: { source: 'de', target: 'en' } })).toThrow(ApiError)
    expect(() => normalizeLookupHistoryInput({ term: 'Haus', language: 'de', pair: { source: 'de', target: 'de' } })).toThrow(ApiError)
  })
})

describe('separate local data clear operations', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  async function seedEverything() {
    await savePreferences({
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'de' },
      railCollapsed: false,
    })
    await saveLocalProfile({ displayName: 'Ada' }, 1_000)
    const collection = await createCollection({ name: 'Travel' }, 1_000)
    await saveItemLocally(SNAPSHOT, 1_000)
    await recordLookupHistory(
      { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
      1_000,
    )
    await saveTranslationHistory(translationInput(), 1_000)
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
    const deck = await createTrainerDeck({ name: 'Travel deck' }, 1_000)
    await createOrUpdateTrainerCard(SNAPSHOT, { deckId: deck.id, now: 1_000 })
    return collection
  }

  it('clears history alone, cache alone, and all local data separately', async () => {
    const collection = await seedEverything()
    await expect(getLocalDataSummary()).resolves.toEqual({
      savedItems: 1,
      collections: 1,
      lookupHistory: 1,
      translationHistory: 1,
      apiCache: 1,
      trainerDecks: 1,
      trainerCards: 1,
      trainerReviews: 0,
      hasProfile: true,
      hasPreferences: true,
      hasProviderSettings: true,
    })

    await expect(clearHistoryData()).resolves.toEqual({
      lookupHistory: 1,
      translationHistory: 1,
    })
    await expect(getLocalDataSummary()).resolves.toMatchObject({
      savedItems: 1,
      collections: 1,
      lookupHistory: 0,
      translationHistory: 0,
      apiCache: 1,
      hasProfile: true,
      hasPreferences: true,
      hasProviderSettings: true,
    })
    expect(await listCollections()).toEqual([collection])

    await expect(clearCacheData()).resolves.toBe(1)
    await expect(getLocalDataSummary()).resolves.toMatchObject({
      savedItems: 1,
      collections: 1,
      apiCache: 0,
      hasProfile: true,
      hasPreferences: true,
      hasProviderSettings: true,
    })

    await clearAllLocalData()
    await expect(getLocalDataSummary()).resolves.toEqual({
      savedItems: 0,
      collections: 0,
      lookupHistory: 0,
      translationHistory: 0,
      apiCache: 0,
      trainerDecks: 0,
      trainerCards: 0,
      trainerReviews: 0,
      hasProfile: false,
      hasPreferences: false,
      hasProviderSettings: false,
    })
  })

  it('remains usable in memory when IndexedDB is unavailable and resets on reload simulation', async () => {
    vi.stubGlobal('indexedDB', undefined)
    try {
      expect(isMemoryStorageFallbackActive()).toBe(false)
      await savePreferences({
        theme: 'dark',
        textSize: 'small',
        pair: { source: 'es', target: 'it' },
        railCollapsed: true,
      })
      expect(isMemoryStorageFallbackActive()).toBe(true)
      const saved = await saveItemLocally(SNAPSHOT, 1_000)
      await recordLookupHistory(
        { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
        1_000,
      )
      await expect(getLocalDataSummary()).resolves.toMatchObject({
        savedItems: 1,
        lookupHistory: 1,
        hasPreferences: true,
      })
      await clearLookupHistory()
      expect(await getSavedItem(saved.record.id)).toEqual(saved.record)

      resetMemoryStorage()
      await expect(getLocalDataSummary()).resolves.toMatchObject({
        savedItems: 0,
        lookupHistory: 0,
        hasPreferences: false,
      })
    } finally {
      vi.unstubAllGlobals()
      resetMemoryStorage()
    }
  })

  it('keeps translation history list and clear helpers isolated', async () => {
    await saveTranslationHistory(translationInput(), 1_000)
    expect(await listTranslationHistory()).toHaveLength(1)
    await expect(clearTranslationHistory()).resolves.toBe(1)
    expect(await listTranslationHistory()).toEqual([])
    expect(await getApiCacheCount()).toBe(0)
    await expect(clearApiCache()).resolves.toBe(0)
  })
})
