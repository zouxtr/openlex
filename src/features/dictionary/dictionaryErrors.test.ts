import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/errors'
import { describeDictionaryError } from './dictionaryErrors'

describe('dictionary error copy', () => {
  it('gives a non-retryable missing-entry state', () => {
    const copy = describeDictionaryError(
      new ApiError('not-found', 'raw provider detail'),
      'German',
      'Haus',
    )
    expect(copy.title).toBe('No dictionary entry found')
    expect(copy.message).toContain('German entry for “Haus”')
    expect(copy.canRetry).toBe(false)
    expect(copy.message).not.toContain('raw provider detail')
  })

  it('handles invalid requests without retry', () => {
    const copy = describeDictionaryError(
      new ApiError('invalid-request', 'bad'),
      'German',
      'Haus',
    )
    expect(copy.canRetry).toBe(false)
    expect(copy.message).not.toContain('bad')
  })

  it('maps network and timeout failures to retryable connection copy', () => {
    expect(
      describeDictionaryError(new ApiError('network', 'fetch failed'), 'German', 'Haus'),
    ).toMatchObject({ title: 'Could not reach Wiktionary', canRetry: true })
    expect(
      describeDictionaryError(new ApiError('timeout', 'timed out'), 'German', 'Haus'),
    ).toMatchObject({ title: 'Wiktionary request timed out', canRetry: true })
  })

  it('explains an uncached entry specifically while offline', () => {
    const copy = describeDictionaryError(
      new ApiError('network', 'fetch failed'),
      'German',
      'Haus',
      true,
    )
    expect(copy).toMatchObject({ title: 'You are offline', canRetry: true })
    expect(copy.message).toContain('not available in the local cache')
    expect(copy.message).toContain('Previously viewed entries stored in this browser remain readable offline')
  })

  it('uses a generic recoverable copy for unexpected provider failures', () => {
    const copy = describeDictionaryError(new Error('stack details'), 'German', 'Haus')
    expect(copy.title).toBe('Could not load the dictionary entry')
    expect(copy.canRetry).toBe(true)
    expect(copy.message).not.toContain('stack details')
  })
})
