import type { LanguageCode, LanguagePair } from '../../data/languages'

export type ThemePreference = 'light' | 'dark' | 'system'
export type TextSizePreference = 'small' | 'standard' | 'large'

export interface Preferences {
  readonly theme: ThemePreference
  readonly textSize: TextSizePreference
  readonly pair: LanguagePair
  readonly railCollapsed: boolean
  readonly dailyGoal: number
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
  readonly audio?: readonly TrainerAudioReference[]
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

export type TrainerRating = 'again' | 'hard' | 'good' | 'easy'
export type TrainerMode = 'flashcard' | 'multiple-choice' | 'typed' | 'listening'

export interface TrainerAudioReference {
  readonly url: string
  readonly mimeType?: string
  readonly title?: string
  readonly provider?: string
}

export interface TrainerScheduling {
  readonly repetitions: number
  readonly intervalDays: number
  readonly easeFactor: number
  readonly dueAt: number
  readonly lapses: number
  readonly lastReviewedAt?: number
  readonly lastRating?: TrainerRating
}

export interface TrainerDeck {
  readonly id: string
  readonly name: string
  readonly createdAt: number
  readonly updatedAt: number
}

export interface TrainerCard {
  readonly id: string
  readonly deckId: string
  readonly source: SavedItemSnapshot
  readonly front: string
  readonly back: string
  readonly context: string
  readonly audio: readonly TrainerAudioReference[]
  readonly suspended: boolean
  readonly createdAt: number
  readonly updatedAt: number
  readonly scheduling: TrainerScheduling
}

export interface TrainerReviewRecord {
  readonly id: string
  readonly cardId: string
  readonly deckId: string
  readonly mode: TrainerMode
  readonly rating: TrainerRating
  readonly reviewedAt: number
  readonly wasNew: boolean
  readonly correct: boolean
}

