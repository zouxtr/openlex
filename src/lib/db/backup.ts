import { z } from 'zod'
import { isLanguageCode, type LanguageCode } from '../../data/languages'
import { ApiError } from '../api/errors'
import type { Preferences } from './schema'

const languageCodeSchema = z.custom<LanguageCode>(
  (value) => isLanguageCode(value),
  { message: 'Unknown language code' },
)

const pairSchema = z
  .strictObject({
    source: languageCodeSchema,
    target: languageCodeSchema,
  })
  .refine((pair) => pair.source !== pair.target, 'Languages must be different')

const preferencesSchema = z.strictObject({
  theme: z.enum(['light', 'dark', 'system']),
  textSize: z.enum(['small', 'standard', 'large']),
  pair: pairSchema,
  railCollapsed: z.boolean(),
})

const backupSchema = z.strictObject({
  format: z.literal('openlex-backup'),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  preferences: preferencesSchema,
})

export type OpenLexBackupV1 = z.infer<typeof backupSchema>

export function createBackup(
  preferences: Preferences,
  exportedAt = new Date().toISOString(),
): OpenLexBackupV1 {
  const result = backupSchema.safeParse({
    format: 'openlex-backup',
    version: 1,
    exportedAt,
    preferences,
  })
  if (!result.success) {
    throw new ApiError('invalid-request', 'Could not create a valid backup from local settings.', {
      cause: result.error,
      code: 'invalid-backup-source',
    })
  }
  return result.data
}

export function serializeBackup(backup: OpenLexBackupV1): string {
  return JSON.stringify(backup, null, 2)
}

export function parseBackup(input: string | unknown): OpenLexBackupV1 {
  let value = input
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input) as unknown
    } catch (error) {
      throw new ApiError('invalid-request', 'The backup file is not valid JSON.', {
        cause: error,
        code: 'invalid-backup-json',
      })
    }
  }
  const result = backupSchema.safeParse(value)
  if (!result.success) {
    throw new ApiError(
      'invalid-request',
      'The backup file does not match a supported OpenLex backup format.',
      { cause: result.error, code: 'invalid-backup-shape' },
    )
  }
  return result.data
}

export function parseBackupJson(input: string): OpenLexBackupV1 {
  return parseBackup(input)
}
