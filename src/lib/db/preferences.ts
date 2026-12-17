import {
  DEFAULT_PAIR,
  isLanguagePair,
} from '../../data/languages'
import {
  closeOpenLexDatabase,
  getOpenLexDatabase,
} from './database'
import type {
  Preferences,
  StoredPreferences,
  TextSizePreference,
  ThemePreference,
} from './schema'

export type {
  Preferences,
  TextSizePreference,
  ThemePreference,
} from './schema'

export const DEFAULT_PREFERENCES: Preferences = Object.freeze({
  theme: 'system',
  textSize: 'standard',
  pair: DEFAULT_PAIR,
  railCollapsed: false,
})

const PREFERENCES_KEY = 'current'

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function isTextSizePreference(value: unknown): value is TextSizePreference {
  return value === 'small' || value === 'standard' || value === 'large'
}

export function normalizePreferences(input: unknown): Preferences {
  if (typeof input !== 'object' || input === null) return DEFAULT_PREFERENCES
  const candidate = input as {
    theme?: unknown
    textSize?: unknown
    pair?: unknown
    railCollapsed?: unknown
  }
  return {
    theme: isThemePreference(candidate.theme) ? candidate.theme : DEFAULT_PREFERENCES.theme,
    textSize: isTextSizePreference(candidate.textSize)
      ? candidate.textSize
      : DEFAULT_PREFERENCES.textSize,
    pair: isLanguagePair(candidate.pair)
      ? { source: candidate.pair.source, target: candidate.pair.target }
      : DEFAULT_PREFERENCES.pair,
    railCollapsed:
      typeof candidate.railCollapsed === 'boolean'
        ? candidate.railCollapsed
        : DEFAULT_PREFERENCES.railCollapsed,
  }
}

export async function loadPreferences(): Promise<Preferences> {
  const database = await getOpenLexDatabase()
  const stored: StoredPreferences | undefined = await database.get(
    'preferences',
    PREFERENCES_KEY,
  )
  if (!stored) return DEFAULT_PREFERENCES
  return normalizePreferences(stored.value)
}

export async function savePreferences(preferences: Preferences): Promise<void> {
  const database = await getOpenLexDatabase()
  const normalized = normalizePreferences(preferences)
  const record: StoredPreferences = { version: 1, value: normalized }
  await database.put('preferences', record, PREFERENCES_KEY)
}

export const closePreferencesDatabase = closeOpenLexDatabase
