import {
  DEFAULT_PAIR,
  isLanguagePair,
} from '../../data/languages'
import { closeOpenLexDatabase } from './database'
import { localStoreGet, localStorePut } from './storage'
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
  dailyGoal: 20,
})

export const MIN_DAILY_GOAL = 1
export const MAX_DAILY_GOAL = 500

const PREFERENCES_KEY = 'current'

export function isDailyGoal(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_DAILY_GOAL &&
    value <= MAX_DAILY_GOAL
  )
}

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
    dailyGoal?: unknown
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
    dailyGoal: isDailyGoal(candidate.dailyGoal)
      ? candidate.dailyGoal
      : DEFAULT_PREFERENCES.dailyGoal,
  }
}

export async function loadPreferences(): Promise<Preferences> {
  const stored = await localStoreGet<StoredPreferences>('preferences', PREFERENCES_KEY)
  if (!stored || typeof stored !== 'object') return DEFAULT_PREFERENCES
  return normalizePreferences(stored.value)
}

export type PreferencesInput = Omit<Preferences, 'dailyGoal'> & {
  readonly dailyGoal?: number
}

export async function savePreferences(preferences: PreferencesInput): Promise<void> {
  const normalized = normalizePreferences(preferences)
  const record: StoredPreferences = { version: 1, value: normalized }
  await localStorePut('preferences', PREFERENCES_KEY, record)
}

export const closePreferencesDatabase = closeOpenLexDatabase
