import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from './database'
import {
  buildTranslationHistoryId,
  clearTranslationHistory,
  deleteTranslationHistory,
  getTranslationHistory,
  getTranslationHistoryCount,
  listTranslationHistory,
  normalizeTranslationHistoryInput,
  saveTranslationHistory,
} from './translationHistory'

const BASE_INPUT = {
  pair: { source: 'en', target: 'de' },
  sourceText: 'House',
  translatedText: 'Haus',
  providerId: 'mymemory',
  providerLabel: 'MyMemory',
  providerAttributionName: 'MyMemory',
  chunkCount: 1,
  cachedChunks: 0,
  providerChunks: 1,
  sourceCharacters: 5,
  providerCharacters: 5,
} as const

describe('translation history repository', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('records successful jobs with pair, text and result metadata', async () => {
    const record = await saveTranslationHistory(BASE_INPUT, 1_000)
    const normalized = normalizeTranslationHistoryInput(BASE_INPUT)
    expect(record).toMatchObject({
      ...normalized,
      id: buildTranslationHistoryId(normalized, 1_000),
      createdAt: 1_000,
    })
    await expect(getTranslationHistory(record.id)).resolves.toEqual(record)
    await expect(listTranslationHistory()).resolves.toEqual([record])
    await expect(getTranslationHistoryCount()).resolves.toBe(1)
  })

  it('lists newest records first and deletes individual records', async () => {
    const older = await saveTranslationHistory(BASE_INPUT, 1_000)
    const newer = await saveTranslationHistory(
      { ...BASE_INPUT, sourceText: 'Dog', translatedText: 'Hund' },
      2_000,
    )
    await expect(listTranslationHistory()).resolves.toEqual([newer, older])

    await expect(deleteTranslationHistory(older.id)).resolves.toBe(true)
    await expect(deleteTranslationHistory(older.id)).resolves.toBe(false)
    await expect(getTranslationHistory(older.id)).resolves.toBeUndefined()
    await expect(listTranslationHistory()).resolves.toEqual([newer])
    await expect(getTranslationHistoryCount()).resolves.toBe(1)
  })

  it('clears all history separately and reports the deleted count', async () => {
    await saveTranslationHistory(BASE_INPUT, 1_000)
    await saveTranslationHistory({ ...BASE_INPUT, sourceText: 'Dog', translatedText: 'Hund' }, 2_000)
    await expect(clearTranslationHistory()).resolves.toBe(2)
    await expect(clearTranslationHistory()).resolves.toBe(0)
    await expect(listTranslationHistory()).resolves.toEqual([])
  })

  it('rejects incomplete or malformed history entries before writing', async () => {
    for (const invalid of [
      null,
      { ...BASE_INPUT, pair: { source: 'en', target: 'en' } },
      { ...BASE_INPUT, sourceText: '   ' },
      { ...BASE_INPUT, translatedText: '' },
      { ...BASE_INPUT, providerId: '' },
      { ...BASE_INPUT, chunkCount: 2, cachedChunks: 0, providerChunks: 0 },
      { ...BASE_INPUT, chunkCount: 2, cachedChunks: 2, providerChunks: 1 },
      { ...BASE_INPUT, sourceCharacters: -1 },
      { ...BASE_INPUT, providerCharacters: 1.5 },
    ]) {
      await expect(saveTranslationHistory(invalid)).rejects.toMatchObject({
        kind: 'invalid-request',
      })
    }
    await expect(getTranslationHistoryCount()).resolves.toBe(0)
  })

  it('normalizes metadata whitespace and deduplicates an identical timestamped record', async () => {
    const first = await saveTranslationHistory(
      {
        ...BASE_INPUT,
        providerId: ' mymemory ',
        providerLabel: ' MyMemory ',
        providerAttributionName: ' MyMemory ',
      },
      4_000,
    )
    expect(first.providerId).toBe('mymemory')
    expect(first.providerLabel).toBe('MyMemory')
    expect(first.providerAttributionName).toBe('MyMemory')

    const second = await saveTranslationHistory(BASE_INPUT, 4_000)
    expect(second.id).toBe(first.id)
    await expect(getTranslationHistoryCount()).resolves.toBe(1)
  })
})
