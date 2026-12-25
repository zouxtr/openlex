import type { TrainerCard } from '../db/schema'
import { normalizeAnswerKey } from './answerCheck'

export interface MultipleChoiceQuestion {
  readonly cardId: string
  readonly prompt: string
  readonly options: readonly string[]
  readonly correctIndex: number
}

export type MultipleChoiceResult =
  | {
      readonly status: 'ready'
      readonly question: MultipleChoiceQuestion
    }
  | {
      readonly status: 'insufficient-distractors'
      readonly message: string
      readonly availableDistractors: number
    }

export interface MultipleChoiceOptions {
  readonly random?: () => number
  readonly maxOptions?: number
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const next = Math.floor(random() * (index + 1))
    const bounded = Math.min(index, Math.max(0, next))
    const value = copy[index]!
    copy[index] = copy[bounded]!
    copy[bounded] = value
  }
  return copy
}

export function buildMultipleChoiceQuestion(
  card: TrainerCard,
  pool: readonly TrainerCard[],
  options: MultipleChoiceOptions = {},
): MultipleChoiceResult {
  const correctAnswer = card.back.trim()
  const correctKey = normalizeAnswerKey(correctAnswer)
  if (!correctAnswer || !correctKey) {
    return {
      status: 'insufficient-distractors',
      availableDistractors: 0,
      message: 'This card does not have a usable answer for multiple-choice review.',
    }
  }
  const maxOptions = Math.min(4, Math.max(2, Math.floor(options.maxOptions ?? 4)))
  const random = options.random ?? Math.random
  const seen = new Set([correctKey])
  const distractors: string[] = []

  for (const candidate of shuffleWithStableOrder(pool, random)) {
    if (distractors.length >= maxOptions - 1) break
    if (candidate.id === card.id || candidate.suspended) continue
    if (
      candidate.source.pair.source !== card.source.pair.source ||
      candidate.source.pair.target !== card.source.pair.target
    ) {
      continue
    }
    const answer = candidate.back.trim()
    const key = normalizeAnswerKey(answer)
    if (!answer || !key || seen.has(key)) continue
    seen.add(key)
    distractors.push(answer)
  }

  if (distractors.length === 0) {
    return {
      status: 'insufficient-distractors',
      availableDistractors: 0,
      message:
        'Multiple-choice needs at least one other saved card with a different answer for this language pair.',
    }
  }

  const combined = shuffled([correctAnswer, ...distractors], random)
  const correctIndex = combined.findIndex(
    (option) => normalizeAnswerKey(option) === correctKey,
  )
  return {
    status: 'ready',
    question: {
      cardId: card.id,
      prompt: card.front,
      options: combined,
      correctIndex,
    },
  }
}

function shuffleWithStableOrder<T>(items: readonly T[], random: () => number): T[] {
  return shuffled(items, random)
}

export function isMultipleChoiceCorrect(
  question: MultipleChoiceQuestion,
  selectedIndex: number,
): boolean {
  return (
    Number.isInteger(selectedIndex) &&
    selectedIndex >= 0 &&
    selectedIndex < question.options.length &&
    selectedIndex === question.correctIndex
  )
}
