import type { LanguageCode, LanguagePair } from '../../data/languages'

export type ThemePreference = 'light' | 'dark' | 'system'
export type TextSizePreference = 'small' | 'standard' | 'large'

export interface Preferences {
  readonly theme: ThemePreference
  readonly textSize: TextSizePreference
  readonly pair: LanguagePair
  readonly railCollapsed: boolean
}

export interface StoredPreferences {
  readonly version: 1
  readonly value: Preferences
}

export type CacheCategory =
  | 'entry'
  | 'suggestions'
  | 'translation'
  | 'conjugation'
  | 'nearby'

export interface ApiCacheRecord {
  readonly provider: string
  readonly category: CacheCategory
  readonly sourceLanguage?: string
  readonly targetLanguage?: string
  readonly input: string
  readonly value: unknown
  readonly createdAt: number
  readonly expiresAt: number
  readonly schemaVersion: string
}

export interface StoredCustomProviderSettings {
  readonly version: 1
  readonly endpoint: string
  readonly apiKey?: string
}

export interface LocalProfile {
  readonly version: 1
  readonly displayName: string
  readonly updatedAt: number
}

export interface SavedCollection {
  readonly id: string
  readonly name: string
  readonly createdAt: number
  readonly updatedAt: number
}

export type SavedItemKind = 'sense' | 'example' | 'phrase'
export type SavedItemDestination = 'library' | 'trainer'

export interface SavedItemSnapshot {
  readonly kind: SavedItemKind
  readonly term: string
  readonly language: LanguageCode
  readonly pair: LanguagePair
  readonly partOfSpeech?: string
  readonly senseId?: string
  readonly text: string
  readonly translation?: string
  readonly labels: readonly string[]
  readonly sourceUrl: string
}

export interface SavedItemRecord extends SavedItemSnapshot {
  readonly id: string
  readonly destinations: readonly SavedItemDestination[]
  readonly favorite: boolean
  readonly tags: readonly string[]
  readonly note: string
  readonly collectionId: string
  readonly createdAt: number
  readonly updatedAt: number
}

export interface LookupHistoryRecord {
  readonly id: string
  readonly term: string
  readonly language: LanguageCode
  readonly pair: LanguagePair
  readonly createdAt: number
  readonly updatedAt: number
}

export interface TranslationHistoryRecord {
  readonly id: string
  readonly pair: LanguagePair
  readonly sourceText: string
  readonly translatedText: string
  readonly providerId: string
  readonly providerLabel: string
  readonly providerAttributionName: string
  readonly chunkCount: number
  readonly cachedChunks: number
  readonly providerChunks: number
  readonly sourceCharacters: number
  readonly providerCharacters: number
  readonly createdAt: number
}
