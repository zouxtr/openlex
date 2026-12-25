import { describe, expect, it } from 'vitest'
import type { TrainerReviewRecord } from '../db/schema'
import { computeTrainerStats, localDayKey } from './statistics'

function at(year: number, month: number, day: number, hour = 12): number {
  return new Date(year, month - 1, day, hour, 0, 0, 0).getTime()
}

function review(
  id: string,
  reviewedAt: number,
  rating: TrainerReviewRecord['rating'],
): TrainerReviewRecord {
  return {
    id,
    cardId: `card-${id}`,
    deckId: 'deck',
    mode: 'flashcard',
    rating,
    reviewedAt,
    wasNew: false,
    correct: rating !== 'again',
  }
}

describe('trainer statistics', () => {
  it('derives daily goal, streak, rating counts and accuracy from stored reviews', () => {
    const now = at(2026, 12, 25, 15)
    const reviews = [
      review('1', at(2026, 12, 23), 'good'),
      review('2', at(2026, 12, 24), 'easy'),
      review('3', at(2026, 12, 25, 9), 'good'),
      review('4', at(2026, 12, 25, 11), 'again'),
      review('5', at(2026, 12, 25, 13), 'hard'),
    ]
    expect(localDayKey(at(2026, 12, 25, 23))).toBe('2026-12-25')
    expect(computeTrainerStats(reviews, now, 4)).toEqual({
      totalReviews: 5,
      reviewsToday: 3,
      dailyGoal: 4,
      goalRemaining: 1,
      goalPercent: 75,
      goalMet: false,
      streakDays: 3,
      again: 1,
      hard: 1,
      good: 2,
      easy: 1,
      accuracyPercent: 80,
    })
    expect(computeTrainerStats(reviews, now, 3)).toMatchObject({
      reviewsToday: 3,
      goalRemaining: 0,
      goalPercent: 100,
      goalMet: true,
    })
  })

  it('keeps a streak alive from yesterday and breaks it after a missed day', () => {
    const now = at(2026, 12, 25, 8)
    const yesterdayOnly = [
      review('1', at(2026, 12, 23), 'good'),
      review('2', at(2026, 12, 24), 'good'),
    ]
    expect(computeTrainerStats(yesterdayOnly, now).streakDays).toBe(2)
    expect(computeTrainerStats(yesterdayOnly, now).reviewsToday).toBe(0)
    expect(
      computeTrainerStats([review('1', at(2026, 12, 23), 'good')], now).streakDays,
    ).toBe(0)
  })

  it('returns consistent empty statistics and safe fallback goal values', () => {
    expect(computeTrainerStats([], at(2026, 12, 25), 0)).toMatchObject({
      totalReviews: 0,
      reviewsToday: 0,
      dailyGoal: 20,
      goalRemaining: 20,
      goalPercent: 0,
      goalMet: false,
      streakDays: 0,
      accuracyPercent: 0,
    })
  })
})
