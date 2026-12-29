import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { openDB } from 'idb'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from './database'
import { loadPreferences, savePreferences } from './preferences'
import {
  addItemToTrainer,
  buildSavedItemId,
  getSavedItem,
  getSavedItemCount,
  listSavedItems,
  normalizeSavedItemSnapshot,
  saveItemLocally,
} from './savedItems'
import type { SavedItemSnapshot } from './schema'

function snapshot(overrides: Partial<SavedItemSnapshot> = {}): SavedItemSnapshot {
  return {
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
    ...overrides,
  }
}

describe('normalized saved item snapshots', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('normalizes text, labels and optional fields', () => {
    expect(
      normalizeSavedItemSnapshot({
        ...snapshot(),
        term: '  Haus  ',
        text: ' house; building ',
        translation: '   ',
        labels: [' architecture ', '', 'architecture', 'noun'],
      }),
    ).toEqual(
      snapshot({
        term: 'Haus',
        text: 'house; building',
        translation: undefined,
        labels: ['architecture', 'noun'],
      }),
    )
  })

  it('rejects incomplete, invalid-language or unsafe pair snapshots', () => {
    expect(() => normalizeSavedItemSnapshot(null)).toThrow(
      expect.objectContaining({ kind: 'invalid-request' }),
    )
    for (const invalid of [
      { ...snapshot(), kind: 'unknown' },
      { ...snapshot(), term: '   ' },
      { ...snapshot(), text: '' },
      { ...snapshot(), sourceUrl: '' },
      { ...snapshot(), language: 'xx' },
      { ...snapshot(), pair: { source: 'de', target: 'de' } },
    ]) {
      expect(() => normalizeSavedItemSnapshot(invalid)).toThrow(
        expect.objectContaining({ kind: 'invalid-request' }),
      )
    }
  })

  it('stores one record per snapshot, assigns both destinations and stays idempotent', async () => {
    const input = snapshot()
    const first = await saveItemLocally(input, 1_000)
    expect(first.created).toBe(true)
    expect(first.record).toMatchObject({
      ...input,
      destinations: ['library', 'trainer'],
      createdAt: 1_000,
      updatedAt: 1_000,
    })
    expect(first.record.id).toBe(buildSavedItemId(input))

    const second = await saveItemLocally({ ...input, term: ' Haus ', labels: ['other'] }, 2_000)
    expect(second.created).toBe(false)
    expect(second.record).toEqual(first.record)
    await expect(getSavedItemCount()).resolves.toBe(1)
    await expect(listSavedItems()).resolves.toEqual([first.record])
  })

  it('keeps distinct kinds, senses, pairs and texts separate', async () => {
    const variants: SavedItemSnapshot[] = [
      snapshot(),
      snapshot({ kind: 'example', text: 'Das Haus ist groß.', senseId: 'sense-1' }),
      snapshot({ kind: 'phrase', text: 'nach Hause', senseId: undefined, translation: undefined }),
      snapshot({ pair: { source: 'de', target: 'fr' } }),
      snapshot({ senseId: 'sense-2', text: 'household' }),
      snapshot({ kind: 'example', text: 'Das Haus ist groß.', senseId: 'sense-2' }),
    ]
    for (const [index, variant] of variants.entries()) {
      const result = await saveItemLocally(variant, 1_000 + index)
      expect(result.created).toBe(true)
    }
    await expect(getSavedItemCount()).resolves.toBe(variants.length)
    const records = await listSavedItems()
    expect(records).toHaveLength(variants.length)
    expect(records.map((record) => record.text)).toEqual(
      expect.arrayContaining(variants.map((variant) => variant.text)),
    )
    expect(records.every((record) => record.destinations.includes('trainer'))).toBe(true)
    expect(records.every((record) => record.destinations.includes('library'))).toBe(true)
    expect(new Set(records.map((record) => record.id)).size).toBe(variants.length)
  })

  it('orders saved items by most recent update', async () => {
    const older = await saveItemLocally(snapshot({ senseId: 'sense-1' }), 1_000)
    const newer = await saveItemLocally(snapshot({ senseId: 'sense-2', text: 'home' }), 2_000)
    await expect(listSavedItems()).resolves.toEqual([newer.record, older.record])
  })

  it('adds phrases to the trainer without duplicating or overwriting library saves', async () => {
    const phrase = snapshot({
      kind: 'phrase',
      term: 'Hello.',
      text: 'Hello.',
      translation: 'Hallo.',
      senseId: undefined,
      partOfSpeech: undefined,
      labels: ['phrasebook', 'greetings'],
      sourceUrl: 'https://github.com/zouxtr/openlex',
    })
    const first = await addItemToTrainer(phrase, 1_000)
    expect(first.created).toBe(true)
    expect(first.record.destinations).toEqual(['trainer'])

    const second = await addItemToTrainer({ ...phrase }, 2_000)
    expect(second.created).toBe(false)
    expect(second.record).toEqual(first.record)
    await expect(getSavedItemCount()).resolves.toBe(1)

    const saved = await saveItemLocally(phrase, 3_000)
    expect(saved.created).toBe(false)
    expect(saved.record.destinations).toEqual(['library', 'trainer'])
    expect(saved.record.updatedAt).toBe(3_000)
    await expect(getSavedItem(buildSavedItemId(phrase))).resolves.toEqual(saved.record)
    await expect(getSavedItemCount()).resolves.toBe(1)
  })

  it('upgrades an existing version-2 database without losing preferences', async () => {
    const legacy = await openDB('openlex', 2, {
      upgrade(database) {
        database.createObjectStore('preferences')
        const cache = database.createObjectStore('apiCache')
        cache.createIndex('by-expires', 'expiresAt')
        cache.createIndex('by-created', 'createdAt')
        database.createObjectStore('providerSettings')
      },
    })
    await legacy.put(
      'preferences',
      {
        version: 1,
        value: {
          theme: 'dark',
          textSize: 'large',
          pair: { source: 'de', target: 'fr' },
          railCollapsed: true,
        },
      },
      'current',
    )
    legacy.close()

    await expect(getSavedItemCount()).resolves.toBe(0)
    await expect(loadPreferences()).resolves.toEqual({
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'de', target: 'fr' },
      railCollapsed: true,
      dailyGoal: 20,
    })
    const saved = await saveItemLocally(snapshot(), 5_000)
    expect(saved.created).toBe(true)
    await expect(getSavedItemCount()).resolves.toBe(1)
    await savePreferences({
      theme: 'light',
      textSize: 'small',
      pair: { source: 'en', target: 'de' },
      railCollapsed: false,
    })
  })
})
