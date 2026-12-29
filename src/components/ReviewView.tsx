import { useMemo } from 'react';
import { AlertTriangle, ArrowRight, Calendar, CheckCircle2, Clock, Flame, Play } from 'lucide-react';
import { getAllCuratedLines, getOpeningById } from '../data/openings';
import { formatDueLabel, getDueLines } from '../chess/sm2';
import type { UserTrainingStats } from '../chess/stats';
import { toLocalDateKey } from '../utils/storage';
import type { AppRoute, LineProgress } from '../types/chess';
import { ProgressRing } from './ProgressRing';

interface ReviewViewProps {
  progressMap: Record<string, LineProgress>;
  stats: UserTrainingStats;
  onNavigate: (route: AppRoute) => void;
}

/** Build last 12 weeks (84 days) of real activity cells for the heatmap */
function buildHeatmapCells(activityByDate: Record<string, number>, now: Date = new Date()) {
  const cells: Array<{ key: string; count: number; label: string }> = [];
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - 83);
  for (let i = 0; i < 84; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = toLocalDateKey(d);
    const count = activityByDate[key] ?? 0;
    const label = `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${count} ${count === 1 ? 'run' : 'runs'}`;
    cells.push({ key, count, label });
  }
  return cells;
}

export function ReviewView({ progressMap, stats, onNavigate }: ReviewViewProps) {
  const allLines = useMemo(() => getAllCuratedLines(), []);
  const dueItems = useMemo(() => getDueLines(allLines, progressMap), [allLines, progressMap]);

  const weakItems = useMemo(
    () => dueItems.filter((item) => item.status === 'weak'),
    [dueItems]
  );

  // Upcoming reviews strictly from real dueDate values in the future
  const upcomingItems = useMemo(() => {
    const nowMs = Date.now();
    return allLines
      .map((line) => ({ line, progress: progressMap[line.id] }))
      .filter((x): x is { line: typeof allLines[number]; progress: LineProgress } => {
        if (!x.progress || x.progress.attempts === 0 || x.progress.lastHadMistake) return false;
        const dueMs = new Date(x.progress.dueDate).getTime();
        return Number.isFinite(dueMs) && dueMs > nowMs;
      })
      .sort((a, b) => new Date(a.progress.dueDate).getTime() - new Date(b.progress.dueDate).getTime())
      .slice(0, 6);
  }, [allLines, progressMap]);

  const heatmapCells = useMemo(() => buildHeatmapCells(stats.activityByDate), [stats.activityByDate]);
  const heatmapTotal = useMemo(
    () => heatmapCells.reduce((sum, c) => sum + c.count, 0),
    [heatmapCells]
  );

  const totalPracticed = Object.values(progressMap).filter((p) => p.attempts > 0).length;
  const masteryPercent = allLines.length > 0 ? Math.round((stats.linesLearned / allLines.length) * 100) : 0;

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      {/* Header + Summary Card */}
      <section className="atelier-card mb-6 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <ProgressRing percent={masteryPercent} size={64} strokeWidth={5} />
            <div>
              <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                Daily Review
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {dueItems.length > 0
                  ? `${dueItems.length} ${dueItems.length === 1 ? 'line is' : 'lines are'} ready for spaced-repetition practice.`
                  : 'Intervals grow from 1 → 3 → 7 → 14 → 30 days on clean runs.'}
              </p>
              {stats.currentStreakDays > 0 && (
                <div className="mt-1.5 inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--gold)]">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{stats.currentStreakDays}-day streak</span>
                </div>
              )}
            </div>
          </div>

          {dueItems.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  view: 'train',
                  openingId: dueItems[0].line.openingId,
                  lineId: dueItems[0].line.id,
                  mode: weakItems.length > 0 ? 'learn' : 'practice',
                  source: 'review',
                })
              }
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Start Review
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate({ view: 'home' })}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Learn New Lines
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      {/* Activity Heatmap — rendered ONLY when real practice history exists */}
      {stats.hasActivity && (
        <section className="atelier-card mb-6 rounded-xl p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Practice Activity (Last 12 Weeks)</h2>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {heatmapTotal} {heatmapTotal === 1 ? 'run' : 'runs'} in 12 weeks
            </span>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="overflow-x-auto pb-1">
              <div className="inline-grid grid-flow-col grid-rows-7 gap-1.5">
                {heatmapCells.map((cell) => {
                  const intensity =
                    cell.count === 0
                      ? 'bg-[var(--surface-elevated)]'
                      : cell.count === 1
                        ? 'bg-[var(--accent)]/35'
                        : cell.count <= 3
                          ? 'bg-[var(--accent)]/65'
                          : 'bg-[var(--accent)]';
                  return (
                    <div
                      key={cell.key}
                      role="img"
                      tabIndex={0}
                      aria-label={cell.label}
                      title={cell.label}
                      className={`h-3.5 w-3.5 rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:h-4 sm:w-4 ${intensity}`}
                    />
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] shrink-0">
              <span>Less</span>
              <span className="h-3 w-3 rounded-[2px] bg-[var(--surface-elevated)]" aria-hidden="true" />
              <span className="h-3 w-3 rounded-[2px] bg-[var(--accent)]/35" aria-hidden="true" />
              <span className="h-3 w-3 rounded-[2px] bg-[var(--accent)]/65" aria-hidden="true" />
              <span className="h-3 w-3 rounded-[2px] bg-[var(--accent)]" aria-hidden="true" />
              <span>More</span>
            </div>
          </div>
        </section>
      )}

      {/* Main Queue or Caught-Up State */}
      {dueItems.length === 0 ? (
        <section className="atelier-card rounded-xl px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)]">
            <CheckCircle2 className="h-6 w-6 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-2xl font-semibold text-[var(--text-primary)]">
            {totalPracticed === 0 ? 'Your review queue is ready' : 'All caught up for today'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
            {totalPracticed === 0
              ? 'Complete any line in Learn or Practice mode and it will automatically be scheduled here for spaced repetition.'
              : 'Every practiced line is scheduled safely ahead. Pick a new opening variation whenever you are ready.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'home' })}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] cursor-pointer"
          >
            Browse Openings
          </button>
        </section>
      ) : (
        <section className="atelier-card overflow-hidden rounded-xl divide-y divide-[var(--border-subtle)]">
          <div className="px-5 py-3.5 text-xs font-semibold text-[var(--text-secondary)]">
            Today&apos;s Queue · Ordered Weakest First ({dueItems.length})
          </div>
          {dueItems.map(({ line, progress, status }) => {
            const opening = getOpeningById(line.openingId);
            const isWeak = status === 'weak';
            return (
              <div
                key={line.id}
                className="flex flex-col gap-3 px-5 py-4 hover:bg-[var(--surface-elevated)]/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {isWeak ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--gold)]">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Weak
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--secondary)]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Due
                      </span>
                    )}
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="text-[var(--text-muted)]">{opening?.name ?? line.openingId}</span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="font-mono text-[var(--secondary)]">{line.eco}</span>
                  </div>

                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {line.name}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                    <span>{formatDueLabel(progress)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{progress.attempts} {progress.attempts === 1 ? 'run' : 'runs'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{progress.mistakes} {progress.mistakes === 1 ? 'mistake' : 'mistakes'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Interval {progress.intervalDays}d</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      view: 'train',
                      openingId: line.openingId,
                      lineId: line.id,
                      mode: isWeak ? 'learn' : 'practice',
                      source: 'review',
                    })
                  }
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {isWeak ? 'Re-learn' : 'Review'}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Upcoming Scheduled Reviews (strictly real future due dates) */}
      {upcomingItems.length > 0 && (
        <section className="mt-6 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] divide-y divide-[var(--border-subtle)]">
          <div className="flex items-center gap-2 px-5 py-3.5 text-xs font-semibold text-[var(--text-secondary)]">
            <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Upcoming Reviews
          </div>
          {upcomingItems.map(({ line, progress }) => {
            const opening = getOpeningById(line.openingId);
            return (
              <div
                key={line.id}
                className="flex items-center justify-between gap-4 px-5 py-3 text-sm"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-medium text-[var(--text-primary)]">{line.name}</span>
                  {opening?.name && (
                    <>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="text-xs text-[var(--text-muted)]">{opening.name}</span>
                    </>
                  )}
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {formatDueLabel(progress)}
                </span>
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}
