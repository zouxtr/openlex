import {
  clearLookupHistory,
  getLookupHistoryCount,
} from './lookupHistory'
import {
  clearTranslationHistory,
  getTranslationHistoryCount,
} from './translationHistory'
import {
  clearApiCache,
  clearStaleApiCache,
  getApiCacheCount,
} from './responseCache'
import { getSavedItemCount } from './savedItems'
import { getTrainerReviewCount, listTrainerCards, listTrainerDecks } from './trainer'
import { listCollections } from './collections'
import { loadLocalProfile } from './profile'
import type { LocalStoreName } from './memoryStorage'
import { localStoreClear, localStoreCount } from './storage'

export interface LocalDataSummary {
  readonly savedItems: number
  readonly collections: number
  readonly lookupHistory: number
  readonly translationHistory: number
  readonly apiCache: number
  readonly trainerDecks: number
  readonly trainerCards: number
  readonly trainerReviews: number
  readonly hasProfile: boolean
  readonly hasPreferences: boolean
  readonly hasProviderSettings: boolean
}

export interface ClearHistoryResult {
  readonly lookupHistory: number
  readonly translationHistory: number
}

export async function getLocalDataSummary(): Promise<LocalDataSummary> {
  const [
    savedItems,
    collections,
    lookupHistory,
    translationHistory,
    apiCache,
    trainerDecks,
    trainerCards,
    trainerReviews,
    profile,
    preferences,
    providerSettings,
  ] = await Promise.all([
    getSavedItemCount(),
    listCollections(),
    getLookupHistoryCount(),
    getTranslationHistoryCount(),
    getApiCacheCount(),
    listTrainerDecks(),
    listTrainerCards(),
    getTrainerReviewCount(),
    loadLocalProfile(),
    localStoreCount('preferences'),
    localStoreCount('providerSettings'),
  ])
  return {
    savedItems,
    collections: collections.length,
    lookupHistory,
    translationHistory,
    apiCache,
    trainerDecks: trainerDecks.length,
    trainerCards: trainerCards.length,
    trainerReviews,
    hasProfile: profile !== null,
    hasPreferences: preferences > 0,
    hasProviderSettings: providerSettings > 0,
  }
}

export async function clearHistoryData(): Promise<ClearHistoryResult> {
  const lookupHistory = await clearLookupHistory()
  const translationHistory = await clearTranslationHistory()
  return { lookupHistory, translationHistory }
}

export async function clearCacheData(): Promise<number> {
  return clearApiCache()
}

const USER_STORES: readonly LocalStoreName[] = [
  'preferences',
  'profile',
  'savedItems',
  'collections',
  'lookupHistory',
  'translationHistory',
  'apiCache',
  'providerSettings',
  'trainerDecks',
  'trainerCards',
  'trainerReviews',
]

export async function clearAllLocalData(): Promise<void> {
  for (const store of USER_STORES) {
    await localStoreClear(store)
  }
}

export async function deleteAllCachedData(): Promise<void> {
  await clearApiCache()
  await clearStaleApiCache()
}
