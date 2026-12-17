import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/errors'
import { describeTranslationFailure } from './TranslationPanel'

describe('translation failure copy', () => {
  it.each([
    ['quota', 'Translation limit reached', false],
    ['network', 'Translation service unreachable', true],
    ['timeout', 'Translation timed out', true],
    ['config', 'Translation service needs configuration', false],
    ['provider', 'Translation service error', true],
    ['http', 'Translation service error', true],
    ['invalid-response', 'Translation unavailable', true],
  ] as const)('maps %s to a clear message and retry policy', (kind, title, canRetry) => {
    const copy = describeTranslationFailure(
      new ApiError(kind, 'provider detail', { provider: 'mock' }),
    )
    expect(copy.title).toBe(title)
    expect(copy.canRetry).toBe(canRetry)
    expect(copy.message.length).toBeGreaterThan(20)
    expect(copy.message).not.toContain('provider detail')
  })

  it('normalizes unknown non-Api failures as retryable provider errors without leaking details', () => {
    expect(describeTranslationFailure(new Error('stack trace'))).toEqual({
      title: 'Translation service error',
      message:
        'The translation service returned an error. The dictionary entry remains available below.',
      canRetry: true,
    })
  })
})
