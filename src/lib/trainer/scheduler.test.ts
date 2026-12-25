import { describe, expect, it } from 'vitest'
import type { TrainerCard, TrainerScheduling } from '../db/schema'
import { buildTrainerCardDraft } from './cards'
import {
  AGAIN_DELAY_MS,
  DAY_MS,
  MAX_EASE_FACTOR,
  MIN_EASE_FACTOR,
  createInitialScheduling,
  getDeckCounts,
  getReviewQueue,
  isCardDue,
  isNewCard,
  resetCardScheduling,
  scheduleReview,
} from './scheduler'

function card(overrides: {
  id?: string
  term?: string
  now?: number
  deckId?: string
  suspended?: boolean
  scheduling?: TrainerScheduling
} = {}): TrainerCard {
  const draft = buildTrainerCardDraft(
    {
      kind: 'sense',
      term: overrides.term ?? 'Haus',
      language: 'de',
      pair: { source: 'de', target: 'en' },
      senseId: overrides.id ?? 'sense-1',
      text: 'house',
      translation: 'house',
      labels: [],
      sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=1',
    },
    {
      deckId: overrides.deckId,
      now: overrides.now ?? 1_000,
    },
  )
  return {
    ...draft,
    suspended: overrides.suspended ?? false,
    ...(overrides.scheduling ? { scheduling: overrides.scheduling } : {}),
  }
}

describe('trainer scheduler', () => {
  it('creates initial scheduling where a new card is due now without counting as reviewed', () => {
    const scheduling = createInitialScheduling(5_000)
    expect(scheduling).toEqual({
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: 5_000,
      lapses: 0,
    })
    const newCard = card({ now: 5_000 })
    expect(isNewCard(newCard)).toBe(true)
    expect(isCardDue(newCard, 5_000)).toBe(false)
    expect(getDeckCounts([newCard], 5_000)).toMatchObject({
      total: 1,
      active: 1,
      suspended: 0,
      newCards: 1,
      due: 0,
      available: 1,
    })
  })

  it('advances good reviews through 1 day, 6 days and the ease multiplier', () => {
    const now = 1_000
    const first = scheduleReview(createInitialScheduling(now), 'good', now)
    expect(first).toMatchObject({
      repetitions: 1,
      intervalDays: 1,
      easeFactor: 2.5,
      dueAt: now + DAY_MS,
      lapses: 0,
      lastReviewedAt: now,
      lastRating: 'good',
    })
    const second = scheduleReview(first, 'good', now + DAY_MS)
    expect(second).toMatchObject({
      repetitions: 2,
      intervalDays: 6,
      dueAt: now + DAY_MS + 6 * DAY_MS,
    })
    const third = scheduleReview(second, 'good', now + 7 * DAY_MS)
    expect(third.intervalDays).toBe(15)
    expect(third.repetitions).toBe(3)
    expect(third.easeFactor).toBe(2.5)
  })

  it('gives hard, easy and again distinct outcomes including lapses and clamping', () => {
    const now = 10_000
    const learning = scheduleReview(createInitialScheduling(now), 'good', now)

    const hard = scheduleReview(learning, 'hard', now + DAY_MS)
    expect(hard).toMatchObject({
      repetitions: 2,
      intervalDays: 1,
      easeFactor: 2.35,
      lapses: 0,
      lastRating: 'hard',
    })

    const easy = scheduleReview(learning, 'easy', now + DAY_MS)
    expect(easy.repetitions).toBe(2)
    expect(easy.intervalDays).toBe(8)
    expect(easy.easeFactor).toBe(2.65)

    const lapsed = scheduleReview(learning, 'again', now + DAY_MS)
    expect(lapsed).toMatchObject({
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.3,
      dueAt: now + DAY_MS + AGAIN_DELAY_MS,
      lapses: 1,
      lastRating: 'again',
    })
    expect(isNewCard({ ...card({ now }), scheduling: lapsed })).toBe(false)

    let lowEase: TrainerScheduling = {
      ...learning,
      easeFactor: 1.32,
    }
    for (let step = 0; step < 5; step += 1) {
      lowEase = scheduleReview(lowEase, 'again', now + step * DAY_MS)
    }
    expect(lowEase.easeFactor).toBe(MIN_EASE_FACTOR)

    let highEase: TrainerScheduling = {
      ...learning,
      easeFactor: 2.9,
    }
    for (let step = 0; step < 5; step += 1) {
      highEase = scheduleReview(highEase, 'easy', now + step * DAY_MS)
    }
    expect(highEase.easeFactor).toBe(MAX_EASE_FACTOR)
  })

  it('rejects invalid timestamps, ease factors and ratings', () => {
    const initial = createInitialScheduling(1_000)
    expect(() => scheduleReview(initial, 'good', -1)).toThrow(/review time/)
    expect(() => scheduleReview({ ...initial, easeFactor: 0 }, 'good', 1_000)).toThrow(
      /ease factor/,
    )
    expect(() =>
      scheduleReview(initial, 'impossible' as never, 1_000),
    ).toThrow(/Unknown rating/)
  })

  it('resets progress to a new card without clearing review history', () => {
    const now = 20_000
    const reviewed = scheduleReview(createInitialScheduling(now), 'good', now)
    const reset = resetCardScheduling(now)
    expect(reset).toEqual(createInitialScheduling(now))
    expect(isNewCard({ ...card({ now }), scheduling: reset })).toBe(true)
    expect(reviewed.lastReviewedAt).toBe(now)
  })

  it('counts due, new and suspended cards accurately and orders the review queue', () => {
    const now = 100 * DAY_MS
    const future = scheduleReview(createInitialScheduling(now), 'good', now)
    const due = {
      ...scheduleReview(createInitialScheduling(now), 'good', now - 3 * DAY_MS),
      dueAt: now - 1_000,
      repetitions: 1,
      intervalDays: 1,
      lastReviewedAt: now - 3 * DAY_MS,
    }
    const newCard = card({ id: 'new', term: 'neu', now: now - 5_000 })
    const dueCard = card({
      id: 'due',
      term: 'alt',
      now: now - 4_000,
      scheduling: due,
    })
    const futureCard = card({
      id: 'future',
      term: 'spaeter',
      now: now - 3_000,
      scheduling: future,
    })
    const suspended = card({
      id: 'suspended',
      term: 'pausiert',
      now: now - 2_000,
      suspended: true,
    })

    const cards = [newCard, dueCard, futureCard, suspended]
    expect(getDeckCounts(cards, now)).toEqual({
      total: 4,
      active: 3,
      suspended: 1,
      newCards: 1,
      due: 1,
      available: 2,
    })
    expect(getReviewQueue(cards, now).map((item) => item.id)).toEqual([
      dueCard.id,
      newCard.id,
    ])
    expect(isCardDue(dueCard, now)).toBe(true)
    expect(isCardDue(futureCard, now)).toBe(false)
    expect(isCardDue(newCard, now)).toBe(false)
  })
})
