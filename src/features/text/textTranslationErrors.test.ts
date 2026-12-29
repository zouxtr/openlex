import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api/errors'
import { describeTextTranslationFailure } from './textTranslationErrors'

describe('text translation failure copy', () => {
  it('shows a specific offline state with cache and retry guidance', () => {
    const copy = describeTextTranslationFailure(
      new ApiError('network', 'Failed to fetch'),
      true,
    )
    expect(copy).toMatchObject({ title: 'You are offline', canRetry: true })
    expect(copy.message).toContain('Reconnect and retry')
    expect(copy.message).toContain('locally cached results')
  })

  it('keeps quota failures non-retryable', () => {
    const copy = describeTextTranslationFailure(
      new ApiError('quota', 'quota exceeded'),
    )
    expect(copy).toMatchObject({ title: 'Translation limit reached', canRetry: false })
  })
})
