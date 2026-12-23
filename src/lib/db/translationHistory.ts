import {
  isLanguagePair,
  type LanguagePair,
} from '../../data/languages'
import { ApiError } from '../api/errors'
import { getOpenLexDatabase } from './database'
import type { TranslationHistoryRecord } from './schema'

export interface TranslationHistoryInput {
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
}

function invalidHistory(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-translation-history' })
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw invalidHistory(`Translation history ${field} is required.`)
  }
  return value
}

function requiredMetadataText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw invalidHistory(`Translation history ${field} is required.`)
  }
  return value.trim()
}

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw invalidHistory(`Translation history ${field} must be a non-negative integer.`)
  }
  return value
}

export function normalizeTranslationHistoryInput(
  input: unknown,
): TranslationHistoryInput {
  if (typeof input !== 'object' || input === null) {
    throw invalidHistory('The translation history entry is missing.')
  }
  const candidate = input as Record<string, unknown>
  if (!isLanguagePair(candidate.pair)) {
    throw invalidHistory('The translation history language pair is invalid.')
  }
  const chunkCount = nonNegativeInteger(candidate.chunkCount, 'chunk count')
  const cachedChunks = nonNegativeInteger(candidate.cachedChunks, 'cached chunk count')
  const providerChunks = nonNegativeInteger(candidate.providerChunks, 'provider chunk count')
  if (cachedChunks + providerChunks !== chunkCount) {
    throw invalidHistory('Translation history chunk counts must add up to the total chunks.')
  }
  return {
    pair: { source: candidate.pair.source, target: candidate.pair.target },
    sourceText: requiredText(candidate.sourceText, 'source text'),
    translatedText: requiredText(candidate.translatedText, 'translated text'),
    providerId: requiredMetadataText(candidate.providerId, 'provider id'),
    providerLabel: requiredMetadataText(candidate.providerLabel, 'provider label'),
    providerAttributionName: requiredMetadataText(
      candidate.providerAttributionName,
      'provider attribution',
    ),
    chunkCount,
    cachedChunks,
    providerChunks,
    sourceCharacters: nonNegativeInteger(candidate.sourceCharacters, 'source characters'),
    providerCharacters: nonNegativeInteger(
      candidate.providerCharacters,
      'provider characters',
    ),
  }
}

export function buildTranslationHistoryId(
  input: TranslationHistoryInput,
  createdAt: number,
): string {
  return JSON.stringify([
    createdAt,
    input.pair.source,
    input.pair.target,
    input.providerId,
    input.sourceText,
    input.translatedText,
  ])
}

export async function saveTranslationHistory(
  input: unknown,
  now = Date.now(),
): Promise<TranslationHistoryRecord> {
  const normalized = normalizeTranslationHistoryInput(input)
  if (!Number.isFinite(now)) {
    throw invalidHistory('Translation history timestamp must be finite.')
  }
  const id = buildTranslationHistoryId(normalized, now)
  const record: TranslationHistoryRecord = {
    ...normalized,
    id,
    createdAt: now,
  }
  const database = await getOpenLexDatabase()
  await database.put('translationHistory', record, id)
  return record
}

export async function getTranslationHistory(
  id: string,
): Promise<TranslationHistoryRecord | undefined> {
  const database = await getOpenLexDatabase()
  return database.get('translationHistory', id)
}

export async function listTranslationHistory(): Promise<TranslationHistoryRecord[]> {
  const database = await getOpenLexDatabase()
  const records = await database.getAll('translationHistory')
  return records.sort(
    (left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id),
  )
}

export async function deleteTranslationHistory(id: string): Promise<boolean> {
  const database = await getOpenLexDatabase()
  const transaction = database.transaction('translationHistory', 'readwrite')
  const existing = await transaction.store.get(id)
  if (!existing) {
    await transaction.done
    return false
  }
  await transaction.store.delete(id)
  await transaction.done
  return true
}

export async function clearTranslationHistory(): Promise<number> {
  const database = await getOpenLexDatabase()
  const transaction = database.transaction('translationHistory', 'readwrite')
  const count = await transaction.store.count()
  await transaction.store.clear()
  await transaction.done
  return count
}

export async function getTranslationHistoryCount(): Promise<number> {
  const database = await getOpenLexDatabase()
  return database.count('translationHistory')
}
