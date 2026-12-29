import { useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Link2,
  Palette,
  Play,
  RotateCcw,
} from 'lucide-react';
import { getCourseEcoRange, replayMoves } from '../chess/epd';
import { playMoveSound } from '../chess/audio';
import { getOpeningProgressSummary, formatDueLabel } from '../chess/sm2';
import { buildHashRoute, formatMoveSequence } from '../chess/trainer';
import { getBoardPalette, type BoardTheme } from '../utils/storage';
import type { AppRoute, LineProgress, OpeningCourse, TrainingMode } from '../types/chess';
import { ExplorerStatsBar } from './ExplorerStats';
import { ProgressRing } from './ProgressRing';
import { VariationMap } from './VariationMap';

interface OpeningViewProps {
  opening: OpeningCourse;
  initialLineId?: string;
  initialTab?: 'map' | 'variations' | 'explorer';
  progressMap: Record<string, LineProgress>;
  theme: 'light' | 'dark';
  boardTheme: BoardTheme;
  muted: boolean;
  onToggleBoardTheme: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function OpeningView({
  opening,
  initialLineId,
  initialTab = 'map',
  progressMap,
  theme,
  boardTheme,
  muted,
  onToggleBoardTheme,
  onNavigate,
}: OpeningViewProps) {
  const defaultLine = opening.lines.find((l) => l.id === initialLineId) ?? opening.lines[0];
  const [selectedLineId, setSelectedLineId] = useState(defaultLine?.id ?? '');
  const [activeTab, setActiveTab] = useState<'map' | 'variations' | 'explorer'>(initialTab);
  const [stepIndex, setStepIndex] = useState<number>(defaultLine ? defaultLine.moves.length : 0);
  const [copied, setCopied] = useState(false);

  const selectedLine = opening.lines.find((l) => l.id === selectedLineId) ?? opening.lines[0];
  const summary = useMemo(() => getOpeningProgressSummary(opening, progressMap), [opening, progressMap]);
  const palette = getBoardPalette(boardTheme, theme);

  const replay = useMemo(() => {
    if (!selectedLine) return { valid: true, steps: [], finalFen: opening.previewFen, finalEpd: '' };
    return replayMoves(selectedLine.moves);
  }, [selectedLine, opening.previewFen]);

  const clampedStep = Math.max(0, Math.min(stepIndex, replay.steps.length));
  const currentFen =
    clampedStep === 0
      ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      : replay.steps[clampedStep - 1]?.fenAfter ?? opening.previewFen;

  const lastMoveHighlight: Record<string, React.CSSProperties> = useMemo(() => {
    if (clampedStep === 0) return {};
    const step = replay.steps[clampedStep - 1];
    if (!step) return {};
    return {
      [step.from]: { backgroundColor: 'rgba(250, 204, 21, 0.30)' },
      [step.to]: { backgroundColor: 'rgba(250, 204, 21, 0.40)' },
    };
  }, [clampedStep, replay.steps]);

  const currentNote = useMemo(() => {
    if (!selectedLine || clampedStep === 0) return null;
    const step = replay.steps[clampedStep - 1];
    if (!step) return null;
    return (
      opening.notes?.[step.epdAfter] ??
      selectedLine.moveNotes?.[clampedStep - 1] ??
      null
    );
  }, [selectedLine, clampedStep, replay.steps, opening.notes]);

  const handleSelectLine = (lineId: string) => {
    const line = opening.lines.find((l) => l.id === lineId);
    setSelectedLineId(lineId);
    setStepIndex(line ? line.moves.length : 0);
    const nextHash = buildHashRoute({ view: 'opening', openingId: opening.id, lineId, tab: activeTab });
    window.history.replaceState(null, '', nextHash);
  };

  const handleStart = (mode: TrainingMode, lineId?: string) => {
    const targetId = lineId ?? selectedLine?.id ?? opening.lines[0]?.id;
    if (!targetId) return;
    onNavigate({ view: 'train', openingId: opening.id, lineId: targetId, mode });
  };

  const handleCopyShareLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}${buildHashRoute({
      view: 'opening',
      openingId: opening.id,
      lineId: selectedLine?.id,
    })}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
      {/* Top breadcrumb & share */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'home' })}
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All openings
        </button>

        <button
          type="button"
          onClick={handleCopyShareLink}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" /> : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {copied ? 'Link copied' : 'Share variation link'}
        </button>
      </div>

      {/* Opening header */}
      <div className="mb-6 flex flex-col gap-5 border-b border-[var(--border-subtle)] pb-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="rounded bg-[var(--secondary-soft)] px-1.5 py-0.5 font-mono font-semibold text-[var(--secondary)]">
              {getCourseEcoRange(opening)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">Play as {opening.side}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {opening.lines.length} {opening.lines.length === 1 ? 'variation' : 'variations'}
            </span>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            {opening.name}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-[15px]">
            {opening.description}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleStart('learn')}
              title="Guided mode with move arrows and position notes"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] shadow-xs hover:bg-[var(--accent-solid-hover)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Learn
            </button>
            <button
              type="button"
              onClick={() => handleStart('practice')}
              title="Test this line from memory without arrows"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/80 px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Practice
            </button>
            <button
              type="button"
              onClick={() => handleStart('drill')}
              title="Cycle through weak and due lines across this opening"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/80 px-4 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Drill
            </button>
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Learn: guided with arrows · Practice: from memory · Drill: mixed weak &amp; due lines
          </p>
        </div>

        <div className="atelier-card flex items-center gap-4 shrink-0 rounded-xl px-5 py-4">
          <ProgressRing percent={summary.percent} size={56} strokeWidth={4.5} />
          <div className="text-xs text-[var(--text-secondary)] tabular-nums space-y-1">
            <div className="font-semibold text-[var(--text-primary)]">
              {summary.learned} learned · {summary.weak} weak
            </div>
            <div>{summary.due} due · {summary.newCount} new</div>
          </div>
        </div>
      </div>

      {/* Main 2-column split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(320px,460px)_1fr] lg:items-start">
        {/* Left: Interactive Preview Board */}
        <section className="space-y-3">
          <div className="board-frame overflow-hidden rounded-xl p-2.5">
            <div className="mx-auto aspect-square w-full max-w-[440px] overflow-hidden rounded-lg">
              <Chessboard
                options={{
                  id: `preview-${opening.id}`,
                  position: currentFen,
                  boardOrientation: opening.side,
                  allowDragging: false,
                  showNotation: true,
                  squareStyles: lastMoveHighlight,
                  animationDurationInMs: 180,
                  lightSquareStyle: { backgroundColor: palette.light },
                  darkSquareStyle: { backgroundColor: palette.dark },
                  alphaNotationStyle: { fontSize: '10px', fontWeight: 600, opacity: 0.78 },
                  numericNotationStyle: { fontSize: '10px', fontWeight: 600, opacity: 0.78 },
                  boardStyle: { borderRadius: '10px', overflow: 'hidden' },
                }}
              />
            </div>
          </div>

          {/* Stepper Controls */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Reset preview to starting position"
                onClick={() => setStepIndex(0)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Previous move"
                disabled={clampedStep === 0}
                onClick={() => {
                  const nextIdx = Math.max(0, clampedStep - 1);
                  setStepIndex(nextIdx);
                  const step = replay.steps[clampedStep - 1];
                  if (step) {
                    playMoveSound({ isCapture: false, isCastle: false, isCheck: false }, muted);
                  }
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next move"
                disabled={clampedStep >= replay.steps.length}
                onClick={() => {
                  const nextIdx = Math.min(replay.steps.length, clampedStep + 1);
                  setStepIndex(nextIdx);
                  const step = replay.steps[nextIdx - 1];
                  if (step) {
                    playMoveSound(
                      {
                        san: step.san,
                        isCapture: step.isCapture,
                        isCastle: step.isCastle,
                        isCheck: step.isCheck,
                      },
                      muted
                    );
                  }
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleBoardTheme}
                aria-label={`Switch board theme (current: ${boardTheme})`}
                className="ml-1 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="capitalize">{boardTheme}</span>
              </button>
            </div>
            <div className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              Move {clampedStep} / {replay.steps.length}
            </div>
          </div>

          {/* Preview Explanation */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--accent)]">
                {currentNote ? currentNote.title : selectedLine?.name ?? 'Key idea'}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
              {currentNote ? currentNote.note : opening.keyIdea}
            </p>
            {selectedLine && (
              <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 font-mono text-xs leading-relaxed text-[var(--text-muted)]">
                {formatMoveSequence(selectedLine.moves)}
              </div>
            )}
          </div>
        </section>

        {/* Right: Variation Map / Line List / Explorer */}
        <section className="atelier-card rounded-xl p-4 sm:p-5">
          <div
            role="tablist"
            aria-label="Opening details"
            className="mb-4 flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-1"
          >
            {(
              [
                { id: 'map', label: 'Variation map' },
                { id: 'variations', label: 'Lines' },
                { id: 'explorer', label: 'Statistics' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  activeTab === tab.id
                    ? 'bg-[var(--surface-elevated)] text-[var(--accent)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'map' && (
            <VariationMap
              lines={opening.lines}
              progressMap={progressMap}
              activeLineId={selectedLine?.id}
              onSelectLine={handleSelectLine}
              onTrainLine={(lineId) => handleStart('learn', lineId)}
            />
          )}

          {activeTab === 'variations' && (
            <div className="divide-y divide-[var(--border-subtle)]">
              {opening.lines.map((line) => {
                const prog = progressMap[line.id];
                return (
                  <div
                    key={line.id}
                    className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                      selectedLine?.id === line.id ? 'bg-[var(--accent-soft)] -mx-2 px-2 rounded-xl' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectLine(line.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-[var(--text-primary)]">{line.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                        <span className="font-mono text-[var(--secondary)]">{line.eco}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{line.moves.length} half-moves</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDueLabel(prog)}</span>
                      </div>
                      <div className="mt-1 truncate font-mono text-xs text-[var(--text-secondary)]">
                        {formatMoveSequence(line.moves, 8)}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStart('learn', line.id)}
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--accent-solid)] px-3 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] whitespace-nowrap cursor-pointer"
                      >
                        Learn
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStart('practice', line.id)}
                        className="inline-flex h-8 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] whitespace-nowrap cursor-pointer"
                      >
                        Practice
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'explorer' && (
            <div className="space-y-4">
              <p className="text-xs text-[var(--text-secondary)]">
                Statistics update live as you step through the preview board on the left.
              </p>
              <ExplorerStatsBar fen={currentFen} />
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
