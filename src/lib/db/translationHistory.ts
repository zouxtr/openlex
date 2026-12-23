import {
  isLanguagePair,
  type LanguagePair,
} from '../../data/languages'
import { ApiError } from '../api/errors'
import { localStoreClear, localStoreDelete, localStoreGet, localStoreGetAll, localStorePut } from './storage'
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

export function normalizeTranslationHistoryRecord(
  input: unknown,
): TranslationHistoryRecord {
  if (typeof input !== 'object' || input === null) {
    throw invalidHistory('The translation history entry is missing.')
  }
  const candidate = input as Record<string, unknown>
  const normalized = normalizeTranslationHistoryInput(candidate)
  const id = requiredMetadataText(candidate.id, 'id')
  const createdAt = nonNegativeInteger(candidate.createdAt, 'created timestamp')
  if (id !== buildTranslationHistoryId(normalized, createdAt)) {
    throw invalidHistory('The translation history id does not match its record.')
  }
  return { ...normalized, id, createdAt }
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
  if (!Number.isFinite(now) || now < 0) {
    throw invalidHistory('Translation history timestamp must be non-negative and finite.')
  }
  const id = buildTranslationHistoryId(normalized, now)
  const record: TranslationHistoryRecord = {
    ...normalized,
    id,
    createdAt: now,
  }
  await localStorePut('translationHistory', id, record)
  return record
}

export async function getTranslationHistory(
  id: string,
): Promise<TranslationHistoryRecord | undefined> {
  return localStoreGet<TranslationHistoryRecord>('translationHistory', id)
}

export async function listTranslationHistory(): Promise<TranslationHistoryRecord[]> {
  const records = await localStoreGetAll<TranslationHistoryRecord>('translationHistory')
  return records.sort(
    (left, right) => right.createdAt - left.createdAt || left.id.localeCompare(right.id),
  )
}

export async function deleteTranslationHistory(id: string): Promise<boolean> {
  const existing = await localStoreGet<TranslationHistoryRecord>('translationHistory', id)
  if (!existing) return false
  await localStoreDelete('translationHistory', id)
  return true
}

export async function clearTranslationHistory(): Promise<number> {
  return localStoreClear('translationHistory')
}

export async function getTranslationHistoryCount(): Promise<number> {
  return localStoreGetAll<TranslationHistoryRecord>('translationHistory').then(
    (records) => records.length,
  )
}
