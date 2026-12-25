import type {
  TrainerCard,
  TrainerRating,
  TrainerScheduling,
} from '../db/schema'

export const MIN_EASE_FACTOR = 1.3
export const MAX_EASE_FACTOR = 3
export const DEFAULT_EASE_FACTOR = 2.5
export const AGAIN_DELAY_MS = 10 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

export interface TrainerDeckCounts {
  readonly total: number
  readonly active: number
  readonly suspended: number
  readonly newCards: number
  readonly due: number
  readonly available: number
}

function assertTimestamp(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a non-negative finite timestamp.`)
  }
}

function clampEase(value: number): number {
  return Math.min(MAX_EASE_FACTOR, Math.max(MIN_EASE_FACTOR, Math.round(value * 100) / 100))
}

export function createInitialScheduling(now = 0): TrainerScheduling {
  assertTimestamp(now, 'The review time')
  return {
    repetitions: 0,
    intervalDays: 0,
    easeFactor: DEFAULT_EASE_FACTOR,
    dueAt: now,
    lapses: 0,
  }
}

export function resetCardScheduling(now = Date.now()): TrainerScheduling {
  return createInitialScheduling(now)
}

export function isNewScheduling(scheduling: TrainerScheduling): boolean {
  return (
    scheduling.lastReviewedAt === undefined &&
    scheduling.repetitions === 0 &&
    scheduling.intervalDays === 0 &&
    scheduling.lapses === 0
  )
}

export function isNewCard(card: TrainerCard): boolean {
  return isNewScheduling(card.scheduling)
}

export function isCardDue(card: TrainerCard, now: number): boolean {
  return !card.suspended && !isNewCard(card) && card.scheduling.dueAt <= now
}

export function scheduleReview(
  current: TrainerScheduling,
  rating: TrainerRating,
  now: number,
): TrainerScheduling {
  assertTimestamp(now, 'The review time')
  if (!Number.isFinite(current.easeFactor) || current.easeFactor <= 0) {
    throw new Error('The card ease factor is invalid.')
  }
  const baseEase = clampEase(current.easeFactor)

  if (rating === 'again') {
    return {
      repetitions: 0,
      intervalDays: 0,
      easeFactor: clampEase(baseEase - 0.2),
      dueAt: now + AGAIN_DELAY_MS,
      lapses: current.lapses + 1,
      lastReviewedAt: now,
      lastRating: rating,
    }
  }

  const repetitions = current.repetitions + 1
  let intervalDays: number
  let easeFactor: number

  if (rating === 'hard') {
    easeFactor = clampEase(baseEase - 0.15)
    intervalDays =
      current.repetitions === 0
        ? 1
        : Math.max(1, Math.round(Math.max(1, current.intervalDays) * 0.6))
  } else if (rating === 'good') {
    easeFactor = baseEase
    intervalDays =
      repetitions === 1
        ? 1
        : repetitions === 2
          ? 6
          : Math.max(1, Math.round(Math.max(1, current.intervalDays) * baseEase))
  } else if (rating === 'easy') {
    easeFactor = clampEase(baseEase + 0.15)
    intervalDays =
      repetitions === 1
        ? 4
        : repetitions === 2
          ? 8
          : Math.max(
              1,
              Math.round(Math.max(1, current.intervalDays) * baseEase * 1.3),
            )
  } else {
    throw new Error(`Unknown rating: ${String(rating)}`)
  }

  return {
    repetitions,
    intervalDays,
    easeFactor,
    dueAt: now + intervalDays * DAY_MS,
    lapses: current.lapses,
    lastReviewedAt: now,
    lastRating: rating,
  }
}

export function getDeckCounts(
  cards: readonly TrainerCard[],
  now: number,
): TrainerDeckCounts {
  let suspended = 0
  let newCards = 0
  let due = 0
  for (const card of cards) {
    if (card.suspended) {
      suspended += 1
    } else if (isNewCard(card)) {
      newCards += 1
    } else if (card.scheduling.dueAt <= now) {
      due += 1
    }
  }
  const active = cards.length - suspended
  return {
    total: cards.length,
    active,
    suspended,
    newCards,
    due,
    available: newCards + due,
  }
}

export function getReviewQueue(
  cards: readonly TrainerCard[],
  now: number,
): TrainerCard[] {
  return cards
    .filter(
      (card) =>
        !card.suspended &&
        (isNewCard(card) || card.scheduling.dueAt <= now),
    )
    .sort((left, right) => {
      const leftNew = isNewCard(left)
      const rightNew = isNewCard(right)
      if (leftNew !== rightNew) return leftNew ? 1 : -1
      if (!leftNew) {
        const dueDifference = left.scheduling.dueAt - right.scheduling.dueAt
        if (dueDifference !== 0) return dueDifference
      }
      return (
        left.createdAt - right.createdAt ||
        right.id.localeCompare(left.id)
      )
    })
}
