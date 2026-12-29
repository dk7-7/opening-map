import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  LayoutGrid,
  List,
  Search,
  X,
} from 'lucide-react';
import { CURATED_OPENINGS, getLineById, loadLibraryMeta, matchesOpeningSearch } from '../data/openings';
import { getCourseEcoRange, replayMoves, toEpd } from '../chess/epd';
import { getOpeningProgressSummary } from '../chess/sm2';
import type { UserTrainingStats } from '../chess/stats';
import type { AppRoute, LibraryMeta, LineProgress, OpeningCourse, Side } from '../types/chess';
import type { BoardTheme, LastSession } from '../utils/storage';
import { MiniBoard } from './MiniBoard';
import { ProgressRing } from './ProgressRing';
import heroKnightImg from '../assets/images/hero_knight_academy_1798508955863.jpg';

interface HomeViewProps {
  side: Side;
  onSideChange: (side: Side) => void;
  progressMap: Record<string, LineProgress>;
  stats: UserTrainingStats;
  lastSession: LastSession | null;
  dueCount: number;
  theme: 'light' | 'dark';
  boardTheme: BoardTheme;
  onNavigate: (route: AppRoute) => void;
}

/** Crisp minimalist chess king silhouette icon for White/Black selector */
function KingIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M12 2.5v3.5M10.25 4.25h3.5M7 18.5h10l1.2-6.2c.3-1.5-.85-2.8-2.3-2.8-1.4 0-2.7.75-3.9 1.6-1.2-.85-2.5-1.6-3.9-1.6-1.45 0-2.6 1.3-2.3 2.8L7 18.5ZM6.5 21h11"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={filled ? 'currentColor' : 'none'}
      />
    </svg>
  );
}

/** Find the defining opening move matching the course's preview position */
function findDefiningMove(opening: OpeningCourse): { from: string; to: string } | null {
  const previewEpd = toEpd(opening.previewFen);
  for (const line of opening.lines) {
    const replay = replayMoves(line.moves);
    if (!replay.valid) continue;
    const match = replay.steps.find((s) => s.epdAfter === previewEpd);
    if (match) return { from: match.from, to: match.to };
  }
  const first = opening.lines[0];
  if (!first) return null;
  const fallback = replayMoves(first.moves.slice(0, Math.min(4, first.moves.length)));
  const lastStep = fallback.steps[fallback.steps.length - 1];
  return lastStep ? { from: lastStep.from, to: lastStep.to } : null;
}

export function HomeView({
  side,
  onSideChange,
  progressMap,
  stats,
  lastSession,
  dueCount,
  theme,
  boardTheme,
  onNavigate,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [libraryMeta, setLibraryMeta] = useState<LibraryMeta | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLibraryMeta()
      .then((meta) => {
        if (!cancelled) setLibraryMeta(meta);
      })
      .catch(() => {
        // Non-fatal; fallback copy avoids hardcoded numbers
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trimmed = query.trim();

  const whiteCount = useMemo(() => CURATED_OPENINGS.filter((o) => o.side === 'white').length, []);
  const blackCount = useMemo(() => CURATED_OPENINGS.filter((o) => o.side === 'black').length, []);

  // Precompute each opening's defining move highlight once
  const definingMoves = useMemo(() => {
    const map: Record<string, { from: string; to: string } | null> = {};
    for (const o of CURATED_OPENINGS) {
      map[o.id] = findDefiningMove(o);
    }
    return map;
  }, []);

  const filteredOpenings = useMemo(() => {
    const pool = trimmed ? CURATED_OPENINGS : CURATED_OPENINGS.filter((o) => o.side === side);
    if (!trimmed) return pool;
    return pool.filter((o) => matchesOpeningSearch(o, trimmed));
  }, [side, trimmed]);

  const resumeTarget = useMemo(() => {
    if (!lastSession) return null;
    if (lastSession.openingId.startsWith('lib-')) return null;
    return getLineById(lastSession.openingId, lastSession.lineId) ?? null;
  }, [lastSession]);

  const resumeSummary = useMemo(() => {
    if (!resumeTarget) return null;
    return getOpeningProgressSummary(resumeTarget.opening, progressMap);
  }, [resumeTarget, progressMap]);

  const showQuickStats = stats.totalAttempts > 0 || dueCount > 0;

  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      {/* Editorial Monograph Hero */}
      <section className="atelier-card relative mb-7 overflow-hidden rounded-xl">
        <div className="hero-board-grid pointer-events-none absolute inset-0 opacity-75" aria-hidden="true" />

        <div className="relative grid grid-cols-1 items-center gap-6 px-6 py-7 sm:px-9 sm:py-8 md:grid-cols-[1fr_220px] lg:grid-cols-[1fr_256px]">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.85rem] lg:leading-[1.08]">
              Master your <span className="italic text-[var(--accent)]">openings</span>.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-[15px]">
              Play every move on the board, understand the plan behind it, and drill weak lines with spaced repetition until they stick.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {resumeTarget && lastSession ? (
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('repertoire-toolbar')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] shadow-xs hover:bg-[var(--accent-solid-hover)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                >
                  Browse Openings
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const first =
                      filteredOpenings[0] ??
                      CURATED_OPENINGS.find((o) => o.side === side) ??
                      CURATED_OPENINGS[0];
                    if (first) onNavigate({ view: 'opening', openingId: first.id });
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] shadow-xs hover:bg-[var(--accent-solid-hover)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                >
                  {`Start: ${(filteredOpenings[0] ?? CURATED_OPENINGS.find((o) => o.side === side) ?? CURATED_OPENINGS[0])?.name ?? 'Training'}`}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate({ view: 'library' })}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/80 px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <BookOpen className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                Explore Library
              </button>
            </div>
          </div>

          {/* Framed Sculptural Chess Knight Focal Illustration */}
          <div className="relative mx-auto hidden h-44 w-44 items-center justify-center md:flex lg:h-48 lg:w-48">
            <div className="absolute inset-0 rounded-xl border border-[var(--border-strong)]/60 rotate-2" aria-hidden="true" />
            {!heroImgFailed ? (
              <div
                className={`relative h-full w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] ${
                  theme === 'dark' ? 'bg-[#0c0d0f]' : 'ring-1 ring-black/10 shadow-md bg-[#0C0D0F]'
                }`}
              >
                <img
                  src={heroKnightImg}
                  alt="Sculptural obsidian chess knight on a subtle gridded board"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className={`h-full w-full object-cover ${theme === 'dark' ? 'mix-blend-lighten brightness-105' : ''}`}
                />
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
                <svg width="88" height="88" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                  <path
                    d="M9.5 21.5h9v-1.75c0-.6-.45-1.1-1.05-1.18l-1.55-.2c-.65-.08-1.08-.7-.92-1.34.48-1.92 1.72-4.08 2.02-5.78.22-1.25-.2-2.6-1.08-3.42-.68-.63-1.58-1.02-2.56-1.08l-.36-1.25c-.08-.28-.42-.38-.64-.18L11.2 6.5c-1.15.65-2.25 1.88-2.92 3.15l-.72 1.38c-.18.35-.05.78.3.96l1.36.68c.36.18.8.06 1.01-.28l.62-.98c.38-.6 1.25-.45 1.43.23.22.84-.22 2.2-1.35 3.65-1.08 1.38-1.43 2.72-1.43 4.06V21.5Z"
                    fill="var(--accent)"
                    opacity="0.85"
                  />
                </svg>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Featured Continue Training Card (shown only when real session exists) */}
      {resumeTarget && lastSession && resumeSummary && (
        <section
          aria-label="Continue training"
          className="atelier-card relative mb-6 overflow-hidden rounded-xl border-[var(--accent-border)] p-4 sm:p-5"
          style={{
            backgroundImage:
              'radial-gradient(ellipse at 0% 50%, var(--accent-soft) 0%, transparent 55%)',
          }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <MiniBoard
                fen={resumeTarget.opening.previewFen}
                orientation={resumeTarget.opening.side}
                boardTheme={boardTheme}
                appTheme={theme}
                highlightMove={definingMoves[resumeTarget.opening.id]}
                className="h-20 w-20 shrink-0 shadow-sm sm:h-24 sm:w-24"
              />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent)]">
                  Continue training
                </div>
                <h2 className="mt-0.5 truncate font-display text-xl font-semibold text-[var(--text-primary)]">
                  {resumeTarget.opening.name}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span className="truncate">{resumeTarget.line.name}</span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="capitalize">{lastSession.mode} mode</span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="font-mono tabular-nums">{resumeSummary.percent}% learned</span>
                </div>
                <div className="mt-3 max-w-md">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${resumeSummary.percent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigate({
                  view: 'train',
                  openingId: resumeTarget.opening.id,
                  lineId: resumeTarget.line.id,
                  mode: lastSession.mode,
                })
              }
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Resume Training
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* Quick Stats Strip (strictly real metrics; hidden when no history exists) */}
      {showQuickStats && (
        <section
          aria-label="Your training statistics"
          className="atelier-card mb-6 grid grid-cols-2 divide-y divide-[var(--border-subtle)] rounded-xl sm:flex sm:divide-x sm:divide-y-0"
        >
          <div className="flex-1 px-5 py-3.5">
            <div className="text-xs text-[var(--text-muted)]">Openings learned</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
              {stats.openingsMastered}
              <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
                ({stats.linesLearned} {stats.linesLearned === 1 ? 'line' : 'lines'})
              </span>
            </div>
          </div>

          {stats.accuracyPercent !== null && (
            <div className="flex-1 px-5 py-3.5">
              <div className="text-xs text-[var(--text-muted)]">Training accuracy</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--accent)]">
                {stats.accuracyPercent}%
              </div>
            </div>
          )}

          {stats.currentStreakDays > 0 && (
            <div className="flex-1 px-5 py-3.5">
              <div className="text-xs text-[var(--text-muted)]">Current streak</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--gold)]">
                {stats.currentStreakDays} {stats.currentStreakDays === 1 ? 'day' : 'days'}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate({ view: 'review' })}
            className="flex-1 px-5 py-3.5 text-left hover:bg-[var(--surface-elevated)]/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
          >
            <div className="text-xs text-[var(--text-muted)]">Lines due for review</div>
            <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${dueCount > 0 ? 'text-[var(--secondary)]' : 'text-[var(--text-primary)]'}`}>
              {dueCount}
            </div>
          </button>
        </section>
      )}

      {/* Horizontal Search + Side Segmented Control + Grid/List Toggle */}
      <div id="repertoire-toolbar" className="mb-5 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <label htmlFor="home-opening-search" className="sr-only">
            Search openings
          </label>
          <input
            id="home-opening-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search openings, aliases (Petroff, Jobava London), or ECO…"
            className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] pl-10 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2.5 sm:justify-end">
          {/* Compact White / Black Segmented Control */}
          <div
            role="tablist"
            aria-label="Choose repertoire side"
            className="inline-flex h-11 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={side === 'white'}
              onClick={() => onSideChange('white')}
              className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm ${
                side === 'white'
                  ? 'bg-[var(--surface-elevated)] text-[var(--accent)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <KingIcon filled={false} />
              <span>White</span>
              <span className="font-mono text-[11px] opacity-75 tabular-nums">({whiteCount})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={side === 'black'}
              onClick={() => onSideChange('black')}
              className={`inline-flex h-full items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm ${
                side === 'black'
                  ? 'bg-[var(--surface-elevated)] text-[var(--accent)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <KingIcon filled />
              <span>Black</span>
              <span className="font-mono text-[11px] opacity-75 tabular-nums">({blackCount})</span>
            </button>
          </div>

          {/* Grid / List View Toggle */}
          <div
            role="group"
            aria-label="Layout view"
            className="inline-flex h-11 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-1"
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={`inline-flex h-full w-9 items-center justify-center rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                viewMode === 'grid'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              className={`inline-flex h-full w-9 items-center justify-center rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                viewMode === 'list'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Opening Cards Grid or List */}
      {filteredOpenings.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-6 py-14 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            No curated openings match &ldquo;{query.trim()}&rdquo;
          </p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {libraryMeta
              ? `Search all ${libraryMeta.totalLines.toLocaleString()} named lines in the opening library instead.`
              : 'Search the full named opening library instead.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'library', query: query.trim() })}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] cursor-pointer"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Search Full Library
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <section aria-label={trimmed ? 'Search results' : `${side === 'white' ? 'White' : 'Black'} openings`} className="space-y-8">
          {(trimmed
            ? [{ title: 'Search results', items: filteredOpenings }]
            : [
                {
                  title: side === 'white' ? '1.e4 Openings' : 'Against 1.e4',
                  items: filteredOpenings.filter((o) => o.lines[0]?.moves[0] === 'e4'),
                },
                {
                  title: side === 'white' ? '1.d4 & Flank Openings' : 'Against 1.d4 & Flank',
                  items: filteredOpenings.filter((o) => o.lines[0]?.moves[0] !== 'e4'),
                },
              ].filter((g) => g.items.length > 0)
          ).map((group) => (
            <div key={group.title}>
              {!trimmed && (
                <div className="mb-3 flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-2">
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    {group.title}
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    {group.items.length} {group.items.length === 1 ? 'opening' : 'openings'}
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {group.items.map((opening, idx) => {
                  const summary = getOpeningProgressSummary(opening, progressMap);
                  const ecoRange = getCourseEcoRange(opening);
                  const practiced = summary.learned + summary.due;
                  return (
                    <button
                      key={opening.id}
                      type="button"
                      onClick={() => onNavigate({ view: 'opening', openingId: opening.id })}
                      style={{ animationDelay: `${Math.min(idx * 25, 220)}ms` }}
                      className="atelier-card animate-enter group flex h-full flex-col rounded-xl p-4 text-left hover:-translate-y-0.5 hover:border-[var(--accent-border)] hover:shadow-lg hover:shadow-black/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <div className="mb-3 flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="rounded bg-[var(--secondary-soft)] px-1.5 py-0.5 font-medium text-[var(--secondary)]">
                          {ecoRange}
                        </span>
                        <span className="text-[var(--text-muted)]">
                          {opening.lines.length} {opening.lines.length === 1 ? 'line' : 'lines'}
                        </span>
                      </div>

                      <div className="mx-auto w-full max-w-[216px] rounded-lg border border-[var(--border-subtle)]/70 bg-[var(--surface-elevated)]/45 p-2">
                        <MiniBoard
                          fen={opening.previewFen}
                          orientation={opening.side}
                          boardTheme={boardTheme}
                          appTheme={theme}
                          highlightMove={definingMoves[opening.id]}
                          className="h-auto w-full transition-transform duration-200 group-hover:scale-[1.015]"
                        />
                      </div>

                      <div className="mt-3.5 flex flex-1 flex-col">
                        <h3 className="font-display text-[17px] font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                          {opening.name}
                        </h3>

                        {trimmed && (
                          <div className="mt-1 text-xs capitalize text-[var(--text-muted)]">
                            Play as {opening.side}
                          </div>
                        )}

                        <div className="mt-auto pt-3.5">
                          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                            {practiced > 0 ? (
                              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                                {practiced}/{summary.total} practiced
                              </span>
                            ) : (
                              <span className="font-medium text-[var(--accent)] opacity-90 group-hover:opacity-100">
                                Study line →
                              </span>
                            )}
                            <ProgressRing percent={summary.percent} size={32} strokeWidth={3} />
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      ) : (
        <section aria-label={trimmed ? 'Search results' : `${side === 'white' ? 'White' : 'Black'} openings`}>
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] divide-y divide-[var(--border-subtle)]">
            {filteredOpenings.map((opening) => {
              const summary = getOpeningProgressSummary(opening, progressMap);
              const ecoRange = getCourseEcoRange(opening);
              const practiced = summary.learned + summary.due;
              return (
                <button
                  key={opening.id}
                  type="button"
                  onClick={() => onNavigate({ view: 'opening', openingId: opening.id })}
                  className="group flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-[var(--surface-elevated)]/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] sm:px-5"
                >
                  <MiniBoard
                    fen={opening.previewFen}
                    orientation={opening.side}
                    boardTheme={boardTheme}
                    appTheme={theme}
                    highlightMove={definingMoves[opening.id]}
                    className="h-14 w-14 shrink-0 rounded-lg sm:h-16 sm:w-16"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs font-medium text-[var(--secondary)] tabular-nums">
                        {ecoRange}
                      </span>
                      <span className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
                        {opening.name}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                      <span>
                        {opening.lines.length} {opening.lines.length === 1 ? 'variation' : 'variations'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{opening.side}</span>
                      {practiced > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{practiced}/{summary.total} practiced</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <ProgressRing percent={summary.percent} size={34} strokeWidth={3} />
                    <span className="hidden text-xs font-medium text-[var(--accent)] sm:inline-flex sm:items-center sm:gap-1">
                      Train
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Full Library Bridge */}
      <section className="atelier-card mt-10 flex flex-col gap-4 rounded-xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Looking for a specific variation?
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {libraryMeta
              ? `Explore ${libraryMeta.totalLines.toLocaleString()} named lines across ${libraryMeta.totalFamilies.toLocaleString()} opening families from the public-domain Lichess database (ECO A00–E99).`
              : 'Explore named opening families and variations from the public-domain Lichess database (ECO A00–E99).'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'library' })}
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:self-auto"
        >
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          Browse Library
        </button>
      </section>
    </main>
  );
}
