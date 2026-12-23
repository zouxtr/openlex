import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  ApiCacheRecord,
  SavedItemRecord,
  StoredCustomProviderSettings,
  StoredPreferences,
  TranslationHistoryRecord,
} from './schema'

interface OpenLexDatabase extends DBSchema {
  preferences: {
    key: 'current'
    value: StoredPreferences
  }
  apiCache: {
    key: string
    value: ApiCacheRecord
    indexes: {
      'by-expires': number
      'by-created': number
    }
  }
  providerSettings: {
    key: 'custom'
    value: StoredCustomProviderSettings
  }
  savedItems: {
    key: string
    value: SavedItemRecord
  }
  translationHistory: {
    key: string
    value: TranslationHistoryRecord
    indexes: {
      'by-created': number
    }
  }
}

export const OPENLEX_DATABASE_NAME = 'openlex'
export const OPENLEX_DATABASE_VERSION = 4

let databasePromise: Promise<IDBPDatabase<OpenLexDatabase>> | null = null

export function getOpenLexDatabase(): Promise<IDBPDatabase<OpenLexDatabase>> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable'))
  }
  if (!databasePromise) {
    databasePromise = openDB<OpenLexDatabase>(
      OPENLEX_DATABASE_NAME,
      OPENLEX_DATABASE_VERSION,
      {
        upgrade(database) {
          if (!database.objectStoreNames.contains('preferences')) {
            database.createObjectStore('preferences')
          }
          if (!database.objectStoreNames.contains('apiCache')) {
            const cache = database.createObjectStore('apiCache')
            cache.createIndex('by-expires', 'expiresAt')
            cache.createIndex('by-created', 'createdAt')
          }
          if (!database.objectStoreNames.contains('providerSettings')) {
            database.createObjectStore('providerSettings')
          }
          if (!database.objectStoreNames.contains('savedItems')) {
            database.createObjectStore('savedItems')
          }
          if (!database.objectStoreNames.contains('translationHistory')) {
            const history = database.createObjectStore('translationHistory')
            history.createIndex('by-created', 'createdAt')
          }
        },
      },
    ).catch((error: unknown) => {
      databasePromise = null
      throw error
    })
  }
  return databasePromise
}

export async function closeOpenLexDatabase(): Promise<void> {
  const pending = databasePromise
  databasePromise = null
  if (pending) {
    const database = await pending.catch(() => null)
    database?.close()
  }
}

export async function deleteOpenLexDatabase(): Promise<void> {
  await closeOpenLexDatabase()
  if (typeof indexedDB === 'undefined') return
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(OPENLEX_DATABASE_NAME)
    request.onsuccess = () => resolve()
    request.onblocked = () => resolve()
    request.onerror = () => reject(request.error)
  })
}
