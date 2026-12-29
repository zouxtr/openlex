import type { TrainerRating, TrainerReviewRecord } from '../db/schema'
import { DEFAULT_PREFERENCES } from '../db/preferences'

export const DEFAULT_DAILY_GOAL = DEFAULT_PREFERENCES.dailyGoal

export interface TrainerStats {
  readonly totalReviews: number
  readonly reviewsToday: number
  readonly dailyGoal: number
  readonly goalRemaining: number
  readonly goalPercent: number
  readonly goalMet: boolean
  readonly streakDays: number
  readonly again: number
  readonly hard: number
  readonly good: number
  readonly easy: number
  readonly accuracyPercent: number
}

export function localDayKey(timestamp: number): string {
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function previousLocalDayKey(timestamp: number, daysBack: number): string {
  const date = new Date(timestamp)
  return localDayKey(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysBack).getTime(),
  )
}

export function computeTrainerStats(
  reviews: readonly TrainerReviewRecord[],
  now = Date.now(),
  dailyGoal: number = DEFAULT_DAILY_GOAL,
): TrainerStats {
  const goal =
    Number.isFinite(dailyGoal) && dailyGoal >= 1
      ? Math.floor(dailyGoal)
      : DEFAULT_DAILY_GOAL
  const todayKey = localDayKey(now)
  const activeDays = new Set<string>()
  const counts: Record<TrainerRating, number> = {
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  }
  let reviewsToday = 0
  for (const review of reviews) {
    counts[review.rating] += 1
    const key = localDayKey(review.reviewedAt)
    activeDays.add(key)
    if (key === todayKey) reviewsToday += 1
  }

  let streakDays = 0
  if (activeDays.has(todayKey)) {
    while (activeDays.has(previousLocalDayKey(now, streakDays))) {
      streakDays += 1
    }
  } else if (activeDays.has(previousLocalDayKey(now, 1))) {
    let offset = 1
    while (activeDays.has(previousLocalDayKey(now, offset))) {
      streakDays += 1
      offset += 1
    }
  }

  const totalReviews = reviews.length
  const recalled = totalReviews - counts.again
  return {
    totalReviews,
    reviewsToday,
    dailyGoal: goal,
    goalRemaining: Math.max(0, goal - reviewsToday),
    goalPercent: Math.min(100, Math.round((reviewsToday / goal) * 100)),
    goalMet: reviewsToday >= goal,
    streakDays,
    again: counts.again,
    hard: counts.hard,
    good: counts.good,
    easy: counts.easy,
    accuracyPercent:
      totalReviews === 0 ? 0 : Math.round((recalled / totalReviews) * 100),
  }
}
