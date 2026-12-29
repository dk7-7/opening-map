import type { LineProgress, OpeningCourse } from '../types/chess';
import { getLineStatus } from './sm2';
import { toLocalDateKey } from '../utils/storage';

export interface UserTrainingStats {
  openingsMastered: number;
  linesLearned: number;
  totalAttempts: number;
  totalMistakes: number;
  accuracyPercent: number | null;
  currentStreakDays: number;
  activityByDate: Record<string, number>;
  hasActivity: boolean;
}

/** Merge persisted activity log with real lastPracticedAt dates from progressMap */
export function buildMergedActivity(
  progressMap: Record<string, LineProgress>,
  activityLog: Record<string, number>
): Record<string, number> {
  const merged: Record<string, number> = { ...activityLog };
  for (const prog of Object.values(progressMap)) {
    if (!prog || prog.attempts === 0 || !prog.lastPracticedAt) continue;
    const d = new Date(prog.lastPracticedAt);
    if (!Number.isFinite(d.getTime())) continue;
    const key = toLocalDateKey(d);
    if (!merged[key]) {
      merged[key] = 1;
    }
  }
  return merged;
}

/** Calculate consecutive active days ending today or yesterday strictly from real records */
export function calculateCurrentStreak(activityByDate: Record<string, number>, now: Date = new Date()): number {
  const activeDates = Object.entries(activityByDate)
    .filter(([, count]) => count > 0)
    .map(([key]) => key);
  if (activeDates.length === 0) return 0;

  const set = new Set(activeDates);
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toLocalDateKey(cursor);

  // If user hasn't practiced today yet, allow streak to continue from yesterday
  if (!set.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    if (!set.has(toLocalDateKey(cursor))) return 0;
  }

  let streak = 0;
  while (set.has(toLocalDateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Compute strictly honest user statistics from saved progress and activity log */
export function computeUserStats(
  openings: OpeningCourse[],
  progressMap: Record<string, LineProgress>,
  activityLog: Record<string, number>,
  now: Date = new Date()
): UserTrainingStats {
  let openingsMastered = 0;
  let linesLearned = 0;

  for (const opening of openings) {
    let masteredInOpening = 0;
    for (const line of opening.lines) {
      const status = getLineStatus(progressMap[line.id], now);
      if (status === 'learned' || status === 'due') {
        linesLearned++;
        masteredInOpening++;
      }
    }
    if (opening.lines.length > 0 && masteredInOpening === opening.lines.length) {
      openingsMastered++;
    }
  }

  let totalAttempts = 0;
  let totalMistakes = 0;
  let cleanRuns = 0;

  for (const prog of Object.values(progressMap)) {
    if (!prog || prog.attempts <= 0) continue;
    totalAttempts += prog.attempts;
    totalMistakes += prog.mistakes;
    if (!prog.lastHadMistake && prog.streak > 0) {
      cleanRuns += Math.min(prog.attempts, prog.streak);
    }
  }

  // Honest accuracy based on clean outcomes vs total attempts + mistakes
  const totalEvents = totalAttempts + totalMistakes;
  const accuracyPercent =
    totalAttempts > 0 && totalEvents > 0
      ? Math.max(0, Math.min(100, Math.round(((totalEvents - totalMistakes) / totalEvents) * 100)))
      : null;

  void cleanRuns;

  const activityByDate = buildMergedActivity(progressMap, activityLog);
  const currentStreakDays = calculateCurrentStreak(activityByDate, now);
  const hasActivity = Object.values(activityByDate).some((c) => c > 0);

  return {
    openingsMastered,
    linesLearned,
    totalAttempts,
    totalMistakes,
    accuracyPercent,
    currentStreakDays,
    activityByDate,
    hasActivity,
  };
}
