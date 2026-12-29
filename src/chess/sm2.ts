import type { LineProgress, LineStatus, OpeningCourse, OpeningLine } from '../types/chess';

/** Exact review intervals specified by the implementation plan */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Advance interval: 1 -> 3 -> 7 -> 14 -> 30 days. A mistake always resets to 1 day. */
export function getNextIntervalDays(currentIntervalDays: number, hadMistake: boolean): number {
  if (hadMistake) {
    return REVIEW_INTERVALS_DAYS[0];
  }
  const idx = REVIEW_INTERVALS_DAYS.indexOf(currentIntervalDays as (typeof REVIEW_INTERVALS_DAYS)[number]);
  if (idx === -1) {
    // Handle new lines (0 days) or any custom value
    const next = REVIEW_INTERVALS_DAYS.find((d) => d > currentIntervalDays);
    return next ?? REVIEW_INTERVALS_DAYS[REVIEW_INTERVALS_DAYS.length - 1];
  }
  return REVIEW_INTERVALS_DAYS[Math.min(idx + 1, REVIEW_INTERVALS_DAYS.length - 1)];
}

/** Record the outcome of finishing a line run and return updated LineProgress */
export function recordLineResult(
  existing: LineProgress | undefined,
  lineId: string,
  openingId: string,
  mistakesInRun: number,
  now: Date = new Date()
): LineProgress {
  const hadMistake = mistakesInRun > 0;
  const currentInterval = existing?.intervalDays ?? 0;
  const intervalDays = getNextIntervalDays(currentInterval, hadMistake);
  const dueDate = new Date(now.getTime() + intervalDays * MS_PER_DAY).toISOString();

  return {
    lineId,
    openingId,
    attempts: (existing?.attempts ?? 0) + 1,
    mistakes: (existing?.mistakes ?? 0) + mistakesInRun,
    streak: hadMistake ? 0 : (existing?.streak ?? 0) + 1,
    intervalDays,
    dueDate,
    lastPracticedAt: now.toISOString(),
    lastHadMistake: hadMistake,
  };
}

/** Classify a line's mastery state for variation maps and progress rings */
export function getLineStatus(progress: LineProgress | undefined, now: Date = new Date()): LineStatus {
  if (!progress || progress.attempts === 0) {
    return 'new';
  }
  const dueTime = new Date(progress.dueDate).getTime();
  const isDue = Number.isFinite(dueTime) && dueTime <= now.getTime();

  if (progress.lastHadMistake || (progress.attempts >= 2 && progress.mistakes / progress.attempts > 0.5 && progress.streak < 2)) {
    return 'weak';
  }
  if (isDue) {
    return 'due';
  }
  return 'learned';
}

/** Score used to sort due lines weakest first (lower score = weaker / higher urgency) */
export function weaknessScore(progress: LineProgress | undefined): number {
  if (!progress) return 100;
  let score = 0;
  if (progress.lastHadMistake) score -= 50;
  score += progress.intervalDays * 3;
  score += progress.streak * 6;
  score -= progress.mistakes * 4;
  return score;
}

export interface DueLineItem {
  line: OpeningLine;
  progress: LineProgress;
  status: LineStatus;
  overdueDays: number;
}

/** Collect all lines due today (or weak), sorted weakest first */
export function getDueLines(
  allLines: OpeningLine[],
  progressMap: Record<string, LineProgress>,
  now: Date = new Date()
): DueLineItem[] {
  const nowMs = now.getTime();
  const items: DueLineItem[] = [];

  for (const line of allLines) {
    const progress = progressMap[line.id];
    if (!progress || progress.attempts === 0) continue;

    const dueMs = new Date(progress.dueDate).getTime();
    const isDue = Number.isFinite(dueMs) && dueMs <= nowMs;
    const isWeak = progress.lastHadMistake;

    if (isDue || isWeak) {
      const overdueDays = isDue ? Math.max(0, Math.floor((nowMs - dueMs) / MS_PER_DAY)) : 0;
      items.push({
        line,
        progress,
        status: getLineStatus(progress, now),
        overdueDays,
      });
    }
  }

  return items.sort((a, b) => {
    const scoreDiff = weaknessScore(a.progress) - weaknessScore(b.progress);
    if (scoreDiff !== 0) return scoreDiff;
    return b.overdueDays - a.overdueDays;
  });
}

export interface OpeningProgressSummary {
  total: number;
  learned: number;
  due: number;
  weak: number;
  newCount: number;
  percent: number;
}

export function getOpeningProgressSummary(
  opening: OpeningCourse,
  progressMap: Record<string, LineProgress>,
  now: Date = new Date()
): OpeningProgressSummary {
  const total = opening.lines.length;
  let learned = 0;
  let due = 0;
  let weak = 0;
  let newCount = 0;

  for (const line of opening.lines) {
    const status = getLineStatus(progressMap[line.id], now);
    if (status === 'learned') learned++;
    else if (status === 'due') due++;
    else if (status === 'weak') weak++;
    else newCount++;
  }

  // Treat learned + due (previously completed at least once without failing) partially? Count strictly learned for ring, keep counts honest.
  const mastered = learned + due;
  const percent = total === 0 ? 0 : Math.round((mastered / total) * 100);

  return { total, learned, due, weak, newCount, percent };
}

/** Human-readable next review phrasing */
export function formatDueLabel(progress: LineProgress | undefined, now: Date = new Date()): string {
  if (!progress || progress.attempts === 0) return 'Not started';
  const diffMs = new Date(progress.dueDate).getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / MS_PER_DAY);
  if (progress.lastHadMistake) {
    return diffDays <= 0 ? 'Due now · Needs review' : `Review in ${diffDays}d · Missed last run`;
  }
  if (diffDays <= 0) return 'Due today';
  if (diffDays === 1) return 'Due tomorrow';
  return `Due in ${diffDays} days`;
}
