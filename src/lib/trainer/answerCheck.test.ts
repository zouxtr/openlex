import { describe, expect, it } from 'vitest'
import { checkTypedAnswer, normalizeAnswerKey } from './answerCheck'

describe('typed answer checking', () => {
  it('marks an exact match as exact and correct', () => {
    expect(checkTypedAnswer('Haus', 'Haus')).toMatchObject({
      status: 'exact',
      correct: true,
      exact: true,
      nearMiss: false,
    })
  })

  it('reports an empty answer without marking a near miss', () => {
    expect(checkTypedAnswer('   ', 'Haus')).toMatchObject({
      status: 'empty',
      correct: false,
      nearMiss: false,
    })
  })

  it('accepts case, punctuation and whitespace differences without calling them exact', () => {
    expect(checkTypedAnswer('hallo', 'Hallo')).toMatchObject({
      status: 'case-insensitive',
      correct: true,
      exact: false,
    })
    expect(checkTypedAnswer('hello!', 'Hello')).toMatchObject({
      status: 'punctuation-insensitive',
      correct: true,
      exact: false,
    })
    expect(checkTypedAnswer('  Hallo  ', 'Hallo')).toMatchObject({
      status: 'exact',
      correct: true,
      exact: true,
    })
    expect(checkTypedAnswer('  hallo  ', 'Hallo')).toMatchObject({
      status: 'case-insensitive',
      correct: true,
      exact: false,
    })
  })

  it('normalizes composed and decomposed Unicode without flattering the match as exact', () => {
    const composed = 'café'
    const decomposed = 'cafe\u0301'
    expect(normalizeAnswerKey(composed)).toBe(normalizeAnswerKey(decomposed))
    expect(checkTypedAnswer(decomposed, composed)).toMatchObject({
      status: 'unicode-normalized',
      correct: true,
      exact: false,
      nearMiss: false,
    })
  })

  it('treats missing accents as a near miss under the required policy and accepts them when optional', () => {
    expect(checkTypedAnswer('cafe', 'café')).toMatchObject({
      status: 'accent-mismatch',
      correct: false,
      exact: false,
      nearMiss: true,
    })
    expect(checkTypedAnswer('cafe', 'café', { accentPolicy: 'optional' })).toMatchObject({
      status: 'accent-insensitive',
      correct: true,
      exact: false,
      nearMiss: false,
    })
  })

  it('does not turn unrelated incorrect answers into near misses', () => {
    expect(checkTypedAnswer('Hund', 'Haus')).toMatchObject({
      status: 'incorrect',
      correct: false,
      exact: false,
      nearMiss: false,
    })
  })
})
