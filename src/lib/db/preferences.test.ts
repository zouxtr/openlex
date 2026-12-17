import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closePreferencesDatabase,
  DEFAULT_PREFERENCES,
  loadPreferences,
  normalizePreferences,
  savePreferences,
} from './preferences'
import { getOpenLexDatabase } from './database'
import type { StoredPreferences } from './schema'

function deleteDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('openlex')
    request.onsuccess = () => resolve()
    request.onblocked = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

describe('preferences normalization', () => {
  it('accepts a complete, valid preference object', () => {
    const input = {
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'de' },
      railCollapsed: true,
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
    })
  })
})

describe('preferences persistence', () => {
  beforeEach(async () => {
    await closePreferencesDatabase()
    await deleteDatabase()
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await closePreferencesDatabase()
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

  it('rejects when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(loadPreferences()).rejects.toThrow('IndexedDB is unavailable')
  })
})
