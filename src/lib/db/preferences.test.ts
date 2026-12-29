import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closePreferencesDatabase,
  DEFAULT_PREFERENCES,
  loadPreferences,
  normalizePreferences,
  savePreferences,
} from './preferences'
import { getOpenLexDatabase, deleteOpenLexDatabase } from './database'
import { resetMemoryStorage } from './memoryStorage'
import type { StoredPreferences } from './schema'

describe('preferences normalization', () => {
  it('accepts a complete, valid preference object', () => {
    const input = {
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'de' },
      railCollapsed: true,
      dailyGoal: 35,
    }
    expect(normalizePreferences(input)).toEqual(input)
  })

  it('falls back field-by-field for malformed input', () => {
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(normalizePreferences('dark')).toEqual(DEFAULT_PREFERENCES)
    expect(
      normalizePreferences({
        theme: 'neon',
        textSize: 'giant',
        pair: { source: 'fr', target: 'fr' },
        railCollapsed: 'yes',
        dailyGoal: 0,
      }),
    ).toEqual(DEFAULT_PREFERENCES)
    expect(
      normalizePreferences({
        theme: 'light',
        textSize: 'small',
        pair: { source: 'es', target: 'it' },
        railCollapsed: false,
      }),
    ).toEqual({
      theme: 'light',
      textSize: 'small',
      pair: { source: 'es', target: 'it' },
      railCollapsed: false,
      dailyGoal: 20,
    })
    expect(normalizePreferences({ dailyGoal: 501 })).toEqual(DEFAULT_PREFERENCES)
    expect(normalizePreferences({ dailyGoal: 1.5 })).toEqual(DEFAULT_PREFERENCES)
    expect(normalizePreferences({ dailyGoal: 1 })).toMatchObject({ dailyGoal: 1 })
    expect(normalizePreferences({ dailyGoal: 500 })).toMatchObject({ dailyGoal: 500 })
  })
})

describe('preferences persistence', () => {
  beforeEach(async () => {
    vi.unstubAllGlobals()
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closePreferencesDatabase()
    resetMemoryStorage()
  })

  it('returns defaults when nothing has been saved', async () => {
    await expect(loadPreferences()).resolves.toEqual(DEFAULT_PREFERENCES)
  })

  it('round-trips appearance and pair preferences through IndexedDB', async () => {
    const preferences = {
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'de', target: 'fr' },
      railCollapsed: true,
      dailyGoal: 40,
    } as const
    await savePreferences(preferences)
    const stored = await loadPreferences()
    expect(stored).toEqual(preferences)
  })

  it('normalizes stored values when loading', async () => {
    await savePreferences({
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'en' },
      railCollapsed: false,
    })
    await closePreferencesDatabase()
    const database = await getOpenLexDatabase()
    await database.put(
      'preferences',
      {
        version: 1,
        value: {
          theme: 'invalid',
          textSize: 'huge',
          pair: { source: 'fr', target: 'fr' },
          railCollapsed: 42,
        },
      } as unknown as StoredPreferences,
      'current',
    )

    const loaded = await loadPreferences()
    expect(loaded).toEqual(DEFAULT_PREFERENCES)
  })

  it('keeps preferences usable in memory when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(loadPreferences()).resolves.toEqual(DEFAULT_PREFERENCES)

    const preferences = {
      theme: 'dark',
      textSize: 'small',
      pair: { source: 'es', target: 'it' },
      railCollapsed: true,
      dailyGoal: 30,
    } as const
    await savePreferences(preferences)
    await expect(loadPreferences()).resolves.toEqual(preferences)
  })
})
