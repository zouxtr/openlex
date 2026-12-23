import { getOpenLexDatabase } from './database'
import {
  activateMemoryStorageFallback,
  getMemoryStore,
  isMemoryStorageFallbackActive,
  type LocalStoreName,
} from './memoryStorage'

interface GenericCursor {
  readonly key: unknown
  readonly value: unknown
  delete(): Promise<void>
  continue(): Promise<GenericCursor | null>
}

interface GenericTransaction {
  readonly store: {
    openCursor(): Promise<GenericCursor | null>
  }
  readonly done: Promise<void>
}

interface GenericDatabase {
  get(store: string, key: string): Promise<unknown>
  put(store: string, value: unknown, key: string): Promise<unknown>
  delete(store: string, key: string): Promise<void>
  getAll(store: string): Promise<unknown[]>
  count(store: string): Promise<number>
  clear(store: string): Promise<void>
  transaction(store: string, mode: 'readonly' | 'readwrite'): GenericTransaction
}

async function withDatabase<T>(operation: (database: GenericDatabase) => Promise<T>): Promise<T> {
  const database = (await getOpenLexDatabase()) as unknown as GenericDatabase
  return operation(database)
}

async function runLocalOperation<T>(
  store: LocalStoreName,
  databaseOperation: (database: GenericDatabase) => Promise<T>,
  memoryOperation: (memory: Map<string, unknown>) => T,
): Promise<T> {
  if (isMemoryStorageFallbackActive()) {
    return memoryOperation(getMemoryStore(store))
  }
  try {
    return await withDatabase(databaseOperation)
  } catch {
    activateMemoryStorageFallback()
    return memoryOperation(getMemoryStore(store))
  }
}

export async function localStoreGet<T>(
  store: LocalStoreName,
  key: string,
): Promise<T | undefined> {
  return runLocalOperation(
    store,
    async (database) => (await database.get(store, key)) as T | undefined,
    (memory) => memory.get(key) as T | undefined,
  )
}

export async function localStorePut<T>(
  store: LocalStoreName,
  key: string,
  value: T,
): Promise<void> {
  await runLocalOperation(
    store,
    async (database) => {
      await database.put(store, value, key)
    },
    (memory) => {
      memory.set(key, value)
    },
  )
}

export async function localStoreDelete(store: LocalStoreName, key: string): Promise<void> {
  await runLocalOperation(
    store,
    async (database) => {
      await database.delete(store, key)
    },
    (memory) => {
      memory.delete(key)
    },
  )
}

export async function localStoreEntries<T>(
  store: LocalStoreName,
): Promise<Array<{ key: string; value: T }>> {
  return runLocalOperation(
    store,
    async (database) => {
      const transaction = database.transaction(store, 'readonly')
      const entries: Array<{ key: string; value: T }> = []
      let cursor = await transaction.store.openCursor()
      while (cursor) {
        entries.push({ key: String(cursor.key), value: cursor.value as T })
        cursor = await cursor.continue()
      }
      await transaction.done
      return entries
    },
    (memory) => [...memory.entries()].map(([key, value]) => ({ key, value: value as T })),
  )
}

export async function localStoreGetAll<T>(store: LocalStoreName): Promise<T[]> {
  return runLocalOperation(
    store,
    async (database) => (await database.getAll(store)) as T[],
    (memory) => [...memory.values()] as T[],
  )
}

export async function localStoreCount(store: LocalStoreName): Promise<number> {
  return runLocalOperation(
    store,
    async (database) => database.count(store),
    (memory) => memory.size,
  )
}

export async function localStoreClear(store: LocalStoreName): Promise<number> {
  return runLocalOperation(
    store,
    async (database) => {
      const count = await database.count(store)
      await database.clear(store)
      return count
    },
    (memory) => {
      const count = memory.size
      memory.clear()
      return count
    },
  )
}
