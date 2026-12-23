import { isLanguageCode, isLanguagePair, type LanguageCode, type LanguagePair } from '../../data/languages'
import { ApiError } from '../api/errors'
import {
  localStoreClear,
  localStoreDelete,
  localStoreGet,
  localStoreGetAll,
  localStorePut,
} from './storage'
import type { LookupHistoryRecord } from './schema'

export interface LookupHistoryInput {
  readonly term: string
  readonly language: LanguageCode
  readonly pair: LanguagePair
}

function invalidLookupHistory(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-lookup-history' })
}

export function normalizeLookupHistoryInput(input: unknown): LookupHistoryInput {
  if (typeof input !== 'object' || input === null) {
    throw invalidLookupHistory('The lookup history entry is missing.')
  }
  const candidate = input as Record<string, unknown>
  const term = typeof candidate.term === 'string' ? candidate.term.trim() : ''
  if (!term) throw invalidLookupHistory('A lookup history term is required.')
  if ([...term].length > 200) throw invalidLookupHistory('The lookup history term is too long.')
  if (!isLanguageCode(candidate.language)) {
    throw invalidLookupHistory('The lookup history language is invalid.')
  }
  if (!isLanguagePair(candidate.pair)) {
    throw invalidLookupHistory('The lookup history language pair is invalid.')
  }
  if (candidate.pair.source !== candidate.language) {
    throw invalidLookupHistory('The lookup language must match the pair source language.')
  }
  return {
    term,
    language: candidate.language,
    pair: { source: candidate.pair.source, target: candidate.pair.target },
  }
}

export function buildLookupHistoryId(input: LookupHistoryInput): string {
  return JSON.stringify([input.pair.source, input.pair.target, input.term])
}

export function normalizeLookupHistoryRecord(input: unknown): LookupHistoryRecord {
  if (typeof input !== 'object' || input === null) {
    throw invalidLookupHistory('The lookup history record is missing.')
  }
  const candidate = input as Record<string, unknown>
  const normalized = normalizeLookupHistoryInput(candidate)
  const id = typeof candidate.id === 'string' ? candidate.id : ''
  if (!id || id !== buildLookupHistoryId(normalized)) {
    throw invalidLookupHistory('The lookup history id does not match its record.')
  }
  if (
    typeof candidate.createdAt !== 'number' ||
    !Number.isFinite(candidate.createdAt) ||
    candidate.createdAt < 0 ||
    typeof candidate.updatedAt !== 'number' ||
    !Number.isFinite(candidate.updatedAt) ||
    candidate.updatedAt < 0
  ) {
    throw invalidLookupHistory('The lookup history timestamps are invalid.')
  }
  return {
    ...normalized,
    id,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  }
}

export async function recordLookupHistory(
  input: unknown,
  now = Date.now(),
): Promise<LookupHistoryRecord> {
  const normalized = normalizeLookupHistoryInput(input)
  if (!Number.isFinite(now) || now < 0) {
    throw invalidLookupHistory('The lookup history timestamp is invalid.')
  }
  const id = buildLookupHistoryId(normalized)
  const existing = await localStoreGet<LookupHistoryRecord>('lookupHistory', id)
  const record: LookupHistoryRecord = {
    ...normalized,
    id,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  await localStorePut('lookupHistory', id, record)
  return record
}

export async function getLookupHistory(id: string): Promise<LookupHistoryRecord | undefined> {
  return localStoreGet<LookupHistoryRecord>('lookupHistory', id)
}

export async function listLookupHistory(): Promise<LookupHistoryRecord[]> {
  const records = await localStoreGetAll<LookupHistoryRecord>('lookupHistory')
  return records.sort(
    (left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id),
  )
}

export async function deleteLookupHistory(id: string): Promise<boolean> {
  const existing = await localStoreGet<LookupHistoryRecord>('lookupHistory', id)
  if (!existing) return false
  await localStoreDelete('lookupHistory', id)
  return true
}

export async function clearLookupHistory(): Promise<number> {
  return localStoreClear('lookupHistory')
}

export async function getLookupHistoryCount(): Promise<number> {
  return localStoreGetAll<LookupHistoryRecord>('lookupHistory').then(
    (records) => records.length,
  )
}
