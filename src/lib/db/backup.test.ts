import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/errors'
import {
  createBackup,
  parseBackup,
  parseBackupJson,
  serializeBackup,
  type OpenLexBackupV1,
} from './backup'
import type { Preferences } from './schema'

const preferences: Preferences = {
  theme: 'dark',
  textSize: 'large',
  pair: { source: 'fr', target: 'de' },
  railCollapsed: false,
}

function expectInvalidInput(callback: () => unknown): void {
  try {
    callback()
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ kind: 'invalid-request' })
    return
  }
  throw new Error('Expected backup parsing to fail.')
}

describe('OpenLex backup envelope', () => {
  it('round-trips preferences without provider secrets', () => {
    const backup = createBackup(preferences, '2026-12-17T00:00:00.000Z')
    const text = serializeBackup(backup)
    expect(JSON.parse(text)).toEqual(backup)
    expect(parseBackup(text)).toEqual(backup)
    expect(parseBackupJson(text)).toEqual(backup)
    expect(parseBackup(backup)).toEqual(backup)
    expect(text).not.toContain('apiKey')
    expect(text).not.toContain('endpoint')
    expect(backup).toEqual<OpenLexBackupV1>({
      format: 'openlex-backup',
      version: 1,
      exportedAt: '2026-12-17T00:00:00.000Z',
      preferences,
    })
  })

  it('rejects invalid JSON and unsupported or malformed shapes', () => {
    expectInvalidInput(() => parseBackup('{not json'))
    expectInvalidInput(() => parseBackup(null))

    const valid = createBackup(preferences, '2026-12-17T00:00:00.000Z')
    expectInvalidInput(() => parseBackup({ ...valid, version: 2 }))
    expectInvalidInput(() => parseBackup({ ...valid, unexpected: true }))
    expectInvalidInput(() => parseBackup({ ...valid, format: 'other' }))
    expectInvalidInput(() =>
      parseBackup({
        ...valid,
        preferences: { ...preferences, unexpected: 'field' },
      }),
    )
    expectInvalidInput(() =>
      parseBackup({
        ...valid,
        preferences: { ...preferences, theme: 'neon' },
      }),
    )
    expectInvalidInput(() =>
      parseBackup({
        ...valid,
        preferences: { ...preferences, textSize: 'huge' },
      }),
    )
    expectInvalidInput(() =>
      parseBackup({
        ...valid,
        preferences: { ...preferences, pair: { source: 'fr', target: 'fr' } },
      }),
    )
    expectInvalidInput(() =>
      parseBackup({
        ...valid,
        preferences: { ...preferences, pair: { source: 'unknown', target: 'de' } },
      }),
    )
  })
})
