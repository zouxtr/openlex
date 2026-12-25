import { describe, expect, it } from 'vitest'
import type { LanguageCode } from '../../data/languages'
import type { TrainerCard } from '../db/schema'
import { buildTrainerCardDraft } from './cards'
import { buildMultipleChoiceQuestion, isMultipleChoiceCorrect } from './quiz'

function card(options: {
  id: string
  term?: string
  text?: string
  translation?: string
  language?: LanguageCode
  target?: LanguageCode
  suspended?: boolean
  deck?: string
}): TrainerCard {
  const draft = buildTrainerCardDraft(
    {
      kind: 'sense',
      term: options.term ?? options.id,
      language: options.language ?? 'de',
      pair: {
        source: options.language ?? 'de',
        target: options.target ?? 'en',
      },
      senseId: options.id,
      text: options.text ?? `definition ${options.id}`,
      translation: options.translation ?? `answer ${options.id}`,
      labels: [],
      sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Word&oldid=1',
    },
    { deckId: options.deck ?? 'deck-a', now: 1_000 },
  )
  return { ...draft, suspended: options.suspended ?? false }
}

describe('multiple-choice question generator', () => {
  it('builds unique options from locally saved cards for the same language pair', () => {
    const target = card({ id: 'target', translation: 'house' })
    const pool = [
      target,
      card({ id: 'other-pair', language: 'en', target: 'de', translation: 'Haus' }),
      card({ id: 'duplicate-answer', translation: 'HOUSE!' }),
      card({ id: 'suspended', translation: 'home', suspended: true }),
      card({ id: 'sibling', translation: 'building', deck: 'deck-b' }),
      card({ id: 'other', translation: 'home' }),
    ]
    const result = buildMultipleChoiceQuestion(target, pool, {
      random: () => 0,
    })
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') return
    const { question } = result
    expect(question.options).toHaveLength(3)
    expect(new Set(question.options).size).toBe(question.options.length)
    expect(question.options).toContain('house')
    expect(question.options).toContain('home')
    expect(question.options).not.toContain('Haus')
    expect(question.options).not.toContain('HOUSE!')
    expect(question.options[question.correctIndex]).toBe('house')
    expect(isMultipleChoiceCorrect(question, question.correctIndex)).toBe(true)
    expect(
      isMultipleChoiceCorrect(question, (question.correctIndex + 1) % question.options.length),
    ).toBe(false)
    expect(isMultipleChoiceCorrect(question, -1)).toBe(false)
  })

  it('caps options at four and excludes duplicate answers case-insensitively', () => {
    const target = card({ id: 'target', translation: 'one' })
    const pool = [
      target,
      card({ id: 'two', translation: 'Two' }),
      card({ id: 'two-dup', translation: 'two!' }),
      card({ id: 'three', translation: 'three' }),
      card({ id: 'four', translation: 'four' }),
      card({ id: 'five', translation: 'five' }),
    ]
    const result = buildMultipleChoiceQuestion(target, pool, { random: () => 0.99 })
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') return
    expect(result.question.options).toHaveLength(4)
    expect(new Set(result.question.options)).toHaveLength(4)
  })

  it('handles insufficient distractors honestly instead of inventing options', () => {
    const target = card({ id: 'target', translation: 'house' })
    const sameAnswer = card({ id: 'same', translation: 'house' })
    const otherPair = card({
      id: 'pair',
      language: 'fr',
      target: 'de',
      translation: 'maison',
    })
    const result = buildMultipleChoiceQuestion(target, [
      target,
      sameAnswer,
      otherPair,
      card({ id: 'suspended', translation: 'home', suspended: true }),
    ])
    expect(result).toMatchObject({
      status: 'insufficient-distractors',
      availableDistractors: 0,
    })
  })

  it('returns insufficient-distractors when the card has no usable answer', () => {
    const target = card({ id: 'target', translation: 'house' })
    const unusable = { ...target, back: '   ' }
    expect(buildMultipleChoiceQuestion(unusable, [target])).toMatchObject({
      status: 'insufficient-distractors',
    })
  })
})
