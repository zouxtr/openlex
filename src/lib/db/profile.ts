import { ApiError } from '../api/errors'
import { localStoreClear, localStoreGet, localStorePut } from './storage'
import type { LocalProfile } from './schema'

export const MAX_PROFILE_NAME_LENGTH = 80

function invalidProfile(message: string): ApiError {
  return new ApiError('invalid-request', message, { code: 'invalid-local-profile' })
}

export function normalizeProfileName(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidProfile('The local profile display name must be text.')
  }
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    throw invalidProfile('Enter a display name before saving the local profile.')
  }
  if ([...normalized].length > MAX_PROFILE_NAME_LENGTH) {
    throw invalidProfile(
      `The local profile display name must be ${MAX_PROFILE_NAME_LENGTH} characters or fewer.`,
    )
  }
  return normalized
}

export function normalizeLocalProfile(input: unknown): LocalProfile {
  if (typeof input !== 'object' || input === null) {
    throw invalidProfile('The local profile record is missing.')
  }
  const candidate = input as Record<string, unknown>
  if (candidate.version !== 1) {
    throw invalidProfile('The local profile record version is unsupported.')
  }
  if (
    typeof candidate.updatedAt !== 'number' ||
    !Number.isFinite(candidate.updatedAt) ||
    candidate.updatedAt < 0
  ) {
    throw invalidProfile('The local profile timestamp is invalid.')
  }
  return {
    version: 1,
    displayName: normalizeProfileName(candidate.displayName),
    updatedAt: candidate.updatedAt,
  }
}

export async function loadLocalProfile(): Promise<LocalProfile | null> {
  const stored = await localStoreGet<unknown>('profile', 'current')
  if (stored === undefined) return null
  try {
    return normalizeLocalProfile(stored)
  } catch {
    return null
  }
}

export async function saveLocalProfile(
  input: unknown,
  now = Date.now(),
): Promise<LocalProfile> {
  if (typeof input !== 'object' || input === null) {
    throw invalidProfile('The local profile is missing.')
  }
  const candidate = input as Record<string, unknown>
  if (Object.keys(candidate).some((key) => key !== 'displayName')) {
    throw invalidProfile('The local profile contains unsupported fields.')
  }
  if (!Number.isFinite(now) || now < 0) {
    throw invalidProfile('The local profile timestamp is invalid.')
  }
  const record: LocalProfile = {
    version: 1,
    displayName: normalizeProfileName(candidate.displayName),
    updatedAt: now,
  }
  await localStorePut('profile', 'current', record)
  return record
}

export async function clearLocalProfile(): Promise<void> {
  await localStoreClear('profile')
}
