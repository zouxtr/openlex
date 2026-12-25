export const LOCAL_STORE_NAMES = [
  'preferences',
  'profile',
  'savedItems',
  'collections',
  'lookupHistory',
  'translationHistory',
  'providerSettings',
  'apiCache',
  'trainerDecks',
  'trainerCards',
  'trainerReviews',
] as const

export type LocalStoreName = (typeof LOCAL_STORE_NAMES)[number]

const memoryStores = new Map<LocalStoreName, Map<string, unknown>>()
const fallbackListeners = new Set<() => void>()
let memoryFallbackActive = false

export function getMemoryStore(name: LocalStoreName): Map<string, unknown> {
  let store = memoryStores.get(name)
  if (!store) {
    store = new Map<string, unknown>()
    memoryStores.set(name, store)
  }
  return store
}

export function isMemoryStorageFallbackActive(): boolean {
  return memoryFallbackActive
}

export function activateMemoryStorageFallback(): void {
  if (memoryFallbackActive) return
  memoryFallbackActive = true
  for (const listener of fallbackListeners) listener()
}

export function subscribeMemoryStorageFallback(listener: () => void): () => void {
  fallbackListeners.add(listener)
  return () => {
    fallbackListeners.delete(listener)
  }
}

export function resetMemoryStorage(): void {
  memoryStores.clear()
  memoryFallbackActive = false
}
