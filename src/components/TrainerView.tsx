import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  GitBranch,
  Lightbulb,
  Palette,
  RotateCcw,
  X,
} from 'lucide-react';
import { arrowColorForIntent, replayMoves, resolvePositionNote } from '../chess/epd';
import { checkUserMove, formatSingleMove } from '../chess/trainer';
import { playChessSound, playMoveSound } from '../chess/audio';
import { getBoardPalette, type BoardTheme } from '../utils/storage';
import type {
  AppRoute,
  LineProgress,
  OpeningCourse,
  OpeningLine,
  TrainingMode,
} from '../types/chess';
import { ExplorerStatsBar } from './ExplorerStats';
import { VariationMap } from './VariationMap';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface TrainerViewProps {
  opening: OpeningCourse;
  line: OpeningLine;
  mode: TrainingMode;
  source?: 'opening' | 'review' | 'drill';
  progressMap: Record<string, LineProgress>;
  theme: 'light' | 'dark';
  boardTheme: BoardTheme;
  muted: boolean;
  onToggleBoardTheme: () => void;
  onCompleteLine: (lineId: string, openingId: string, mistakesInRun: number) => LineProgress;
  onNextLine: () => void;
  onSelectLine: (lineId: string, mode?: TrainingMode) => void;
  onNavigate: (route: AppRoute) => void;
}

interface FeedbackBanner {
  kind: 'mistake' | 'correct' | 'hint' | 'complete';
  title: string;
  body: string;
  correctionArrow?: { from: string; to: string };
}

export function TrainerView({
  opening,
  line,
  mode,
  source,
  progressMap,
  theme,
  boardTheme,
  muted,
  onToggleBoardTheme,
  onCompleteLine,
  onNextLine,
  onSelectLine,
  onNavigate,
}: TrainerViewProps) {
  const replay = useMemo(() => replayMoves(line.moves), [line.moves]);
  const [orientation, setOrientation] = useState<'white' | 'black'>(opening.side);
  const [plyIndex, setPlyIndex] = useState<number>(0);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [hintLevel, setHintLevel] = useState<number>(0);
  const [mistakesInRun, setMistakesInRun] = useState<number>(0);
  const [plyMistakes, setPlyMistakes] = useState<number>(0);
  const [sanInput, setSanInput] = useState<string>('');
  const [undoSnapshot, setUndoSnapshot] = useState<{ plyIndex: number; mistakesInRun: number } | null>(null);
  const [lastMistakeArrow, setLastMistakeArrow] = useState<{ from: string; to: string } | null>(null);
  const [lastFeedbackSquares, setLastFeedbackSquares] = useState<{
    kind: 'correct' | 'mistake';
    from: string;
    to: string;
  } | null>(null);
  const [boardEffect, setBoardEffect] = useState<'none' | 'shake' | 'pulse'>('none');
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [completedProgress, setCompletedProgress] = useState<LineProgress | null>(null);
  const [showLineMap, setShowLineMap] = useState(false);
  const [showStats, setShowStats] = useState(false);

  const replyTimerRef = useRef<number | null>(null);
  const effectTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const completionRecordedRef = useRef<boolean>(false);
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const lineMapBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeLineMapRef = useRef<HTMLButtonElement | null>(null);

  const palette = getBoardPalette(boardTheme, theme);

  const clearTimer = useCallback(() => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
  }, []);

  const triggerBoardEffect = useCallback((kind: 'shake' | 'pulse') => {
    if (effectTimerRef.current !== null) {
      window.clearTimeout(effectTimerRef.current);
    }
    setBoardEffect('none');
    requestAnimationFrame(() => {
      setBoardEffect(kind);
      effectTimerRef.current = window.setTimeout(() => {
        setBoardEffect('none');
      }, 480);
    });
  }, []);

  const playerColor: 'w' | 'b' = opening.side === 'white' ? 'w' : 'b';
  const currentFen = plyIndex === 0 ? START_FEN : replay.steps[plyIndex - 1]?.fenAfter ?? START_FEN;
  const isFinished = plyIndex >= replay.steps.length;
  const nextStep = !isFinished ? replay.steps[plyIndex] : null;
  const isUsersTurn = !isFinished && nextStep?.color === playerColor;

  const progressRef = useRef({ plyIndex, mistakesInRun, isFinished });
  progressRef.current = { plyIndex, mistakesInRun, isFinished };

  const resetRun = useCallback(
    (allowUndo = false) => {
      clearTimer();
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
      const { plyIndex: prevPly, mistakesInRun: prevMistakes, isFinished: prevFinished } = progressRef.current;
      if (allowUndo && prevPly > 0 && !prevFinished) {
        setUndoSnapshot({ plyIndex: prevPly, mistakesInRun: prevMistakes });
        undoTimerRef.current = window.setTimeout(() => setUndoSnapshot(null), 4500);
      } else {
        setUndoSnapshot(null);
      }
      setPlyIndex(0);
      setSelectedSquare(null);
      setHintLevel(0);
      setMistakesInRun(0);
      setPlyMistakes(0);
      setLastMistakeArrow(null);
      setLastFeedbackSquares(null);
      setFeedback(
        allowUndo && prevPly > 0 && !prevFinished
          ? {
              kind: 'hint',
              title: 'Line restarted',
              body: 'Back to the starting position. You can undo this restart below.',
            }
          : null
      );
      setCompletedProgress(null);
      setBoardEffect('none');
      completionRecordedRef.current = false;
    },
    [clearTimer]
  );

  const handleUndoRestart = useCallback(() => {
    if (!undoSnapshot) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setPlyIndex(undoSnapshot.plyIndex);
    setMistakesInRun(undoSnapshot.mistakesInRun);
    setUndoSnapshot(null);
    setFeedback(null);
  }, [undoSnapshot]);

  useEffect(() => {
    setOrientation(opening.side);
    resetRun();
  }, [line.id, mode, opening.side, resetRun]);

  useEffect(() => {
    return () => {
      clearTimer();
      if (effectTimerRef.current !== null) window.clearTimeout(effectTimerRef.current);
    };
  }, [clearTimer]);

  // Keep active move visible in scrollable move list
  useEffect(() => {
    activeMoveRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [plyIndex]);

  // Record completion once per run
  useEffect(() => {
    if (isFinished && !completionRecordedRef.current && replay.steps.length > 0) {
      completionRecordedRef.current = true;
      const updated = onCompleteLine(line.id, opening.id, mistakesInRun);
      setCompletedProgress(updated);
      playChessSound('complete', muted);
      setFeedback({
        kind: 'complete',
        title:
          mistakesInRun === 0
            ? 'Line mastered cleanly'
            : `Line complete · ${mistakesInRun} ${mistakesInRun === 1 ? 'mistake' : 'mistakes'}`,
        body:
          mistakesInRun === 0
            ? `Next review scheduled in ${updated.intervalDays} ${updated.intervalDays === 1 ? 'day' : 'days'}.`
            : 'Interval reset to 1 day so this line returns sooner for review.',
      });
    }
  }, [isFinished, line.id, opening.id, mistakesInRun, muted, onCompleteLine, replay.steps.length]);

  // Automatically play opponent's moves when it is NOT the player's turn
  useEffect(() => {
    if (isFinished || isUsersTurn) return;
    if (!nextStep) return;

    clearTimer();
    const delay = plyIndex === 0 ? 320 : 420;
    replyTimerRef.current = window.setTimeout(() => {
      playMoveSound(
        {
          san: nextStep.san,
          isCapture: nextStep.isCapture,
          isCastle: nextStep.isCastle,
          isCheck: nextStep.isCheck,
        },
        muted
      );
      setPlyIndex((p) => p + 1);
      setSelectedSquare(null);
      setHintLevel(0);
      setLastMistakeArrow(null);
      setLastFeedbackSquares(null);
    }, delay);

    return () => clearTimer();
  }, [isFinished, isUsersTurn, nextStep, plyIndex, muted, clearTimer]);

  const currentNote = useMemo(() => {
    if (isFinished) {
      const last = replay.steps[replay.steps.length - 1];
      if (!last) return null;
      return resolvePositionNote(last.epdAfter, line, replay.steps.length - 1, opening.notes ?? {});
    }
    if (mode === 'learn' && isUsersTurn && nextStep) {
      return resolvePositionNote(nextStep.epdAfter, line, plyIndex, opening.notes ?? {});
    }
    if (plyIndex > 0) {
      const prev = replay.steps[plyIndex - 1];
      if (prev) {
        return resolvePositionNote(prev.epdAfter, line, plyIndex - 1, opening.notes ?? {});
      }
    }
    return {
      epd: START_FEN,
      title: opening.name,
      note: opening.keyIdea,
    };
  }, [isFinished, isUsersTurn, mode, nextStep, plyIndex, replay.steps, line, opening]);

  const executeAttempt = useCallback(
    (sourceSquare: string, targetSquare: string): boolean => {
      if (isFinished || !isUsersTurn || !nextStep) return false;
      const check = checkUserMove(currentFen, nextStep.san, sourceSquare, targetSquare, 'q');

      if (check.kind === 'illegal') {
        setSelectedSquare(null);
        return false;
      }

      if (check.kind === 'correct') {
        playMoveSound(
          {
            san: check.expectedSan,
            isCapture: check.isCapture,
            isCastle: check.isCastle,
            isCheck: check.isCheck,
          },
          muted
        );
        setSelectedSquare(null);
        setHintLevel(0);
        setPlyMistakes(0);
        setLastMistakeArrow(null);
        setLastFeedbackSquares({ kind: 'correct', from: sourceSquare, to: targetSquare });
        triggerBoardEffect('pulse');

        const playedNote = resolvePositionNote(nextStep.epdAfter, line, plyIndex, opening.notes ?? {});
        setFeedback({
          kind: 'correct',
          title: `Correct · ${formatSingleMove(check.expectedSan, plyIndex)}`,
          body: playedNote ? playedNote.note : `That matches the ${line.name} plan.`,
        });
        setPlyIndex((p) => p + 1);
        return true;
      }

      // Wrong legal move
      playChessSound('mistake', muted);
      setSelectedSquare(null);
      setMistakesInRun((m) => m + 1);
      setLastFeedbackSquares({ kind: 'mistake', from: sourceSquare, to: targetSquare });
      triggerBoardEffect('shake');

      const shouldRevealAnswer = mode === 'learn' || plyMistakes >= 1;
      setPlyMistakes((pm) => pm + 1);

      if (!shouldRevealAnswer) {
        setLastMistakeArrow(null);
        setFeedback({
          kind: 'mistake',
          title: `Not ${check.playedSan} — try another move`,
          body: 'Look for a move that develops with tempo or fights for the center. Press H for a hint.',
        });
        return false;
      }

      setLastMistakeArrow({ from: check.expectedFrom, to: check.expectedTo });
      const rightNote = resolvePositionNote(nextStep.epdAfter, line, plyIndex, opening.notes ?? {});
      setFeedback({
        kind: 'mistake',
        title: `Not ${check.playedSan} — try ${formatSingleMove(check.expectedSan, plyIndex)}`,
        body: rightNote
          ? rightNote.note
          : `In ${line.name}, play ${check.expectedSan} (${check.expectedFrom} → ${check.expectedTo}) to stay on the plan.`,
        correctionArrow: { from: check.expectedFrom, to: check.expectedTo },
      });
      return false;
    },
    [currentFen, isFinished, isUsersTurn, line, mode, muted, nextStep, opening.notes, plyIndex, plyMistakes, triggerBoardEffect]
  );

  const handleTriggerHint = useCallback(() => {
    if (isFinished || !isUsersTurn || !nextStep) return;
    playChessSound('hint', muted);
    setHintLevel((lvl) => {
      const next = Math.min(2, lvl + 1);
      setFeedback({
        kind: 'hint',
        title: next === 1 ? `Hint: move from ${nextStep.from}` : `Play ${formatSingleMove(nextStep.san, plyIndex)}`,
        body:
          next === 1
            ? `Look at the highlighted piece on ${nextStep.from}. Press Hint again to reveal the full arrow.`
            : resolvePositionNote(nextStep.epdAfter, line, plyIndex, opening.notes ?? {})?.note ??
              `Move from ${nextStep.from} to ${nextStep.to}.`,
      });
      return next;
    });
  }, [isFinished, isUsersTurn, line, muted, nextStep, opening.notes, plyIndex]);

  const handleStepTo = useCallback(
    (targetPly: number) => {
      if (mode !== 'learn' && targetPly > plyIndex) return;
      clearTimer();
      const clamped = Math.max(0, Math.min(replay.steps.length, targetPly));
      setPlyIndex(clamped);
      setSelectedSquare(null);
      setHintLevel(0);
      setPlyMistakes(0);
      setLastMistakeArrow(null);
      setLastFeedbackSquares(null);
      setFeedback(null);
      if (clamped > 0) {
        const step = replay.steps[clamped - 1];
        if (step && clamped > plyIndex) {
          playMoveSound({ san: step.san, isCapture: step.isCapture, isCastle: step.isCastle, isCheck: step.isCheck }, muted);
        } else if (step && clamped < plyIndex) {
          playMoveSound({ isCapture: false, isCastle: false, isCheck: false }, muted);
        }
      }
    },
    [clearTimer, mode, muted, plyIndex, replay.steps]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleTriggerHint();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetRun(true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepTo(plyIndex - 1);
      } else if (e.key === 'ArrowRight' && mode === 'learn') {
        e.preventDefault();
        handleStepTo(plyIndex + 1);
      } else if (e.key === 'Escape' && showLineMap) {
        setShowLineMap(false);
        lineMapBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStepTo, handleTriggerHint, mode, plyIndex, resetRun, showLineMap]);

  useEffect(() => {
    if (showLineMap) {
      closeLineMapRef.current?.focus();
    }
  }, [showLineMap]);

  const handleSanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = sanInput.trim();
    if (!raw || isFinished || !isUsersTurn) return;
    try {
      const chess = new Chess(currentFen);
      const move = chess.move(raw);
      if (move) {
        executeAttempt(move.from, move.to);
        setSanInput('');
      }
    } catch {
      playChessSound('mistake', muted);
      triggerBoardEffect('shake');
      setFeedback({
        kind: 'mistake',
        title: `Unrecognized move "${raw}"`,
        body: 'Enter standard algebraic notation like e4, Nf3, O-O, or Qxd4.',
      });
    }
  };

  const handleSquareClick = ({ square }: { piece: { pieceType: string } | null; square: string }) => {
    if (isFinished || !isUsersTurn) return;

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    if (selectedSquare) {
      const moved = executeAttempt(selectedSquare, square);
      if (moved) return;
    }

    const chess = new Chess(currentFen);
    const pieceOnSq = chess.get(square as Square);
    if (pieceOnSq && pieceOnSq.color === playerColor) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  };

  // Board arrows
  const arrows: Arrow[] = useMemo(() => {
    const list: Arrow[] = [];
    if (mode === 'learn' && isUsersTurn && nextStep) {
      list.push({
        startSquare: nextStep.from,
        endSquare: nextStep.to,
        color: arrowColorForIntent('move'),
      });
      const note = resolvePositionNote(nextStep.epdAfter, line, plyIndex, opening.notes ?? {});
      if (note?.arrows) {
        for (const pa of note.arrows) {
          if (pa.from === nextStep.from && pa.to === nextStep.to) continue;
          list.push({
            startSquare: pa.from,
            endSquare: pa.to,
            color: arrowColorForIntent(pa.intent ?? 'plan'),
          });
        }
      }
    } else if (hintLevel >= 2 && nextStep && isUsersTurn) {
      list.push({
        startSquare: nextStep.from,
        endSquare: nextStep.to,
        color: arrowColorForIntent('hint'),
      });
    } else if (lastMistakeArrow && isUsersTurn) {
      list.push({
        startSquare: lastMistakeArrow.from,
        endSquare: lastMistakeArrow.to,
        color: arrowColorForIntent('mistake'),
      });
    }
    return list;
  }, [hintLevel, isUsersTurn, lastMistakeArrow, line, mode, nextStep, opening.notes, plyIndex]);

  // Square highlights (last move yellow, correct emerald, incorrect red, legal dots)
  const squareStyles: Record<string, React.CSSProperties> = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    const prevStep = plyIndex > 0 ? replay.steps[plyIndex - 1] : null;
    if (prevStep) {
      styles[prevStep.from] = { backgroundColor: 'rgba(250, 204, 21, 0.30)' };
      styles[prevStep.to] = { backgroundColor: 'rgba(250, 204, 21, 0.40)' };
    }

    if (lastFeedbackSquares?.kind === 'correct') {
      styles[lastFeedbackSquares.from] = { backgroundColor: 'rgba(52, 211, 153, 0.34)' };
      styles[lastFeedbackSquares.to] = { backgroundColor: 'rgba(52, 211, 153, 0.46)' };
    } else if (lastFeedbackSquares?.kind === 'mistake') {
      styles[lastFeedbackSquares.from] = { backgroundColor: 'rgba(248, 113, 113, 0.30)' };
      styles[lastFeedbackSquares.to] = { backgroundColor: 'rgba(248, 113, 113, 0.44)' };
    }

    if (hintLevel === 1 && nextStep && isUsersTurn) {
      styles[nextStep.from] = {
        backgroundColor: 'rgba(251, 191, 36, 0.40)',
        boxShadow: 'inset 0 0 0 2px rgba(251, 191, 36, 0.90)',
      };
    }

    if (selectedSquare && isUsersTurn) {
      styles[selectedSquare] = {
        backgroundColor: 'rgba(52, 211, 153, 0.36)',
      };
      const chess = new Chess(currentFen);
      const legalMoves = chess.moves({ square: selectedSquare as Square, verbose: true });
      for (const m of legalMoves) {
        styles[m.to] = {
          background: m.captured
            ? 'radial-gradient(circle, transparent 60%, rgba(15, 23, 42, 0.38) 65%)'
            : 'radial-gradient(circle, rgba(15, 23, 42, 0.32) 19%, transparent 22%)',
        };
      }
    }

    return styles;
  }, [currentFen, hintLevel, isUsersTurn, lastFeedbackSquares, nextStep, plyIndex, replay.steps, selectedSquare]);

  // Pair moves cleanly for scrollable move history
  const movePairs = useMemo(() => {
    const pairs: Array<{
      moveNo: number;
      white: { san: string; ply: number } | null;
      black: { san: string; ply: number } | null;
    }> = [];
    for (let i = 0; i < line.moves.length; i += 2) {
      pairs.push({
        moveNo: Math.floor(i / 2) + 1,
        white: { san: line.moves[i], ply: i + 1 },
        black: line.moves[i + 1] ? { san: line.moves[i + 1], ply: i + 2 } : null,
      });
    }
    return pairs;
  }, [line.moves]);

  const progressPercent =
    replay.steps.length === 0 ? 0 : Math.round((plyIndex / replay.steps.length) * 100);

  const noteTitle = feedback
    ? feedback.title
    : isUsersTurn
      ? mode === 'learn' && currentNote
        ? `Play ${formatSingleMove(nextStep!.san, plyIndex)} · ${currentNote.title}`
        : `Your turn (${opening.side === 'white' ? 'White' : 'Black'})`
      : currentNote?.title ?? 'Coach notes';

  const noteBody = feedback
    ? feedback.body
    : isUsersTurn && mode !== 'learn'
      ? `Find the next move in the ${line.name} line. Use Hint if you need help.`
      : currentNote?.note ?? opening.keyIdea;

  return (
    <main className="mx-auto max-w-7xl px-4 pb-10 pt-3 sm:px-6 sm:pt-4">
      {/* Compact Top Breadcrumb */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            source === 'review'
              ? onNavigate({ view: 'review' })
              : opening.id.startsWith('lib-')
                ? onNavigate({ view: 'library' })
                : onNavigate({ view: 'opening', openingId: opening.id, lineId: line.id })
          }
          className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>
            {source === 'review'
              ? 'Back to Review'
              : opening.id.startsWith('lib-')
                ? 'Back to Library'
                : opening.name}
          </span>
        </button>

        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <span className="rounded bg-[var(--secondary-soft)] px-1.5 py-0.5 font-mono font-medium text-[var(--secondary)]">
            {line.eco}
          </span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">Play as {opening.side}</span>
        </div>
      </div>

      {/* Professional Two-Column Desktop Split (~60% Board / ~40% Coaching Panel) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(340px,1fr)] lg:items-start lg:gap-6">
        {/* LEFT COLUMN: Large Interactive Chessboard + Controls */}
        <section className="flex flex-col items-center lg:items-stretch">
          <div
            className={`board-frame mx-auto w-full max-w-[min(620px,calc(100vh-190px))] rounded-xl p-2 sm:p-3 ${
              boardEffect === 'shake'
                ? 'animate-shake'
                : boardEffect === 'pulse'
                  ? 'animate-correct-pulse'
                  : ''
            }`}
          >
            <div
              className="aspect-square w-full overflow-hidden rounded-lg"
              data-testid="trainer-board"
              role="region"
              aria-label={`Chessboard for ${opening.name}, ${line.name}. ${
                isFinished
                  ? 'Line completed.'
                  : isUsersTurn
                    ? `Your turn as ${opening.side}.`
                    : 'Opponent moving.'
              }`}
            >
              <Chessboard
                options={{
                  id: `trainer-${line.id}`,
                  position: currentFen,
                  boardOrientation: orientation,
                  allowDragging: isUsersTurn && !isFinished,
                  showNotation: true,
                  arrows,
                  squareStyles,
                  animationDurationInMs: 180,
                  lightSquareStyle: { backgroundColor: palette.light },
                  darkSquareStyle: { backgroundColor: palette.dark },
                  alphaNotationStyle: { fontSize: '10px', fontWeight: 600, opacity: 0.78 },
                  numericNotationStyle: { fontSize: '10px', fontWeight: 600, opacity: 0.78 },
                  boardStyle: { borderRadius: '10px', overflow: 'hidden' },
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!targetSquare) return false;
                    return executeAttempt(sourceSquare, targetSquare);
                  },
                  onSquareClick: handleSquareClick,
                }}
              />
            </div>
          </div>

          {/* Board Controls Strip Directly Below Board */}
          <div className="mx-auto mt-3 flex w-full max-w-[min(620px,calc(100vh-190px))] flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => resetRun(true)}
                aria-label="Restart line"
                title="Restart (R)"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Restart</span>
              </button>
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                aria-label="Flip board"
                title="Flip board (F)"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Flip</span>
              </button>
              <button
                type="button"
                onClick={onToggleBoardTheme}
                aria-label={`Switch board theme (current: ${boardTheme})`}
                title={`Board: ${boardTheme === 'sage' ? 'Sage' : 'Classic'}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="capitalize">{boardTheme}</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleStepTo(plyIndex - 1)}
                disabled={plyIndex === 0}
                aria-label="Step back"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleStepTo(plyIndex + 1)}
                disabled={mode !== 'learn' || plyIndex >= replay.steps.length}
                aria-label="Step forward"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowStats((s) => !s)}
                aria-expanded={showStats}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium cursor-pointer ${
                  showStats
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stats</span>
              </button>
            </div>
          </div>

          {/* Keyboard SAN Move Input */}
          <form
            onSubmit={handleSanSubmit}
            className="mx-auto mt-2.5 flex w-full max-w-[min(620px,calc(100vh-190px))] items-center gap-2"
          >
            <label htmlFor="trainer-san-input" className="sr-only">
              Type move in algebraic notation
            </label>
            <input
              id="trainer-san-input"
              type="text"
              value={sanInput}
              onChange={(e) => setSanInput(e.target.value)}
              disabled={isFinished || !isUsersTurn}
              placeholder="Keyboard move (e.g. Nf3, O-O)…"
              className="h-9 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!sanInput.trim() || isFinished || !isUsersTurn}
              className="inline-flex h-9 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer"
            >
              Play move
            </button>
          </form>

          {showStats && (
            <div className="mx-auto mt-3 w-full max-w-[min(620px,calc(100vh-190px))] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
              <ExplorerStatsBar fen={currentFen} />
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Training Panel (Tabs, Progress, Move History, Coach Notes, Actions) */}
        <aside className="atelier-card flex flex-col gap-4 rounded-xl p-4 sm:p-5 lg:max-h-[calc(100vh-116px)]">
          {/* Header: Opening & Line Name */}
          <div>
            <h1 className="font-display text-2xl font-semibold leading-tight text-[var(--text-primary)]">
              {opening.name}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{line.name}</p>
          </div>

          {/* Mode Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Training mode"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-1"
          >
            {(['learn', 'practice', 'drill'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => onSelectLine(line.id, m)}
                className={`h-8 rounded-lg text-xs font-semibold capitalize cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  mode === m
                    ? 'bg-[var(--surface-elevated)] text-[var(--accent)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Animated Progress Bar */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {isFinished ? 'Completed' : 'Line progress'}
              </span>
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {plyIndex} / {replay.steps.length} moves
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Line progress"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isFinished ? 'bg-[var(--gold)]' : 'bg-[var(--accent)]'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Scrollable Move History */}
          <div className="min-h-[96px] flex-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)]/60 p-2.5 clean-scroll lg:max-h-[210px]">
            <div className="space-y-0.5 font-mono text-xs tabular-nums">
              {movePairs.map((pair) => (
                <div key={pair.moveNo} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-1">
                  <span className="text-right pr-1 text-[var(--text-muted)]">{pair.moveNo}.</span>
                  {pair.white && (
                    <button
                      ref={plyIndex === pair.white.ply ? activeMoveRef : undefined}
                      type="button"
                      disabled={mode !== 'learn' && pair.white.ply > plyIndex}
                      onClick={() => handleStepTo(pair.white!.ply)}
                      className={`rounded px-2 py-1 text-left transition-colors ${
                        plyIndex === pair.white.ply
                          ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                          : pair.white.ply < plyIndex
                            ? 'text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer'
                            : 'text-[var(--text-muted)]/60'
                      }`}
                    >
                      {pair.white.san}
                    </button>
                  )}
                  {pair.black ? (
                    <button
                      ref={plyIndex === pair.black.ply ? activeMoveRef : undefined}
                      type="button"
                      disabled={mode !== 'learn' && pair.black.ply > plyIndex}
                      onClick={() => handleStepTo(pair.black!.ply)}
                      className={`rounded px-2 py-1 text-left transition-colors ${
                        plyIndex === pair.black.ply
                          ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                          : pair.black.ply < plyIndex
                            ? 'text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer'
                            : 'text-[var(--text-muted)]/60'
                      }`}
                    >
                      {pair.black.san}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Coach Feedback Panel */}
          <section
            aria-live="polite"
            className={`rounded-xl border p-4 ${
              feedback?.kind === 'mistake'
                ? 'border-[var(--danger)]/45 bg-[var(--danger-soft)]'
                : feedback?.kind === 'complete'
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                  : feedback?.kind === 'correct'
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)]/60'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {feedback?.kind === 'mistake' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
              ) : feedback?.kind === 'complete' || feedback?.kind === 'correct' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">{noteTitle}</h2>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{noteBody}</p>

                {undoSnapshot && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={handleUndoRestart}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
                    >
                      Undo restart
                    </button>
                  </div>
                )}

                {completedProgress && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={() => resetRun(false)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry line
                    </button>
                    {mode === 'learn' && (
                      <button
                        type="button"
                        onClick={() => onSelectLine(line.id, 'practice')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                      >
                        Practice from memory
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Action Controls Row */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleTriggerHint}
              disabled={isFinished || !isUsersTurn}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm"
            >
              <Lightbulb className="h-4 w-4 shrink-0 text-[var(--gold)]" aria-hidden="true" />
              Hint
            </button>

            <button
              ref={lineMapBtnRef}
              type="button"
              onClick={() => setShowLineMap(true)}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm"
            >
              <GitBranch className="h-4 w-4 shrink-0 text-[var(--secondary)]" aria-hidden="true" />
              Line map
            </button>

            <button
              type="button"
              onClick={onNextLine}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-2.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:text-sm"
            >
              Next
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <p className="hidden text-center text-[11px] text-[var(--text-muted)] sm:block">
            Shortcuts: H hint · F flip · R restart · ← back
          </p>
        </aside>
      </div>

      {/* Line Map Drawer Modal */}
      {showLineMap && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Variation line map"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setShowLineMap(false)}
        >
          <div
            className="max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-2xl clean-scroll sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {opening.name} · Line map
                </h2>
                <p className="text-xs text-[var(--text-muted)]">Select any variation to jump right into it.</p>
              </div>
              <button
                ref={closeLineMapRef}
                type="button"
                aria-label="Close line map"
                onClick={() => {
                  setShowLineMap(false);
                  lineMapBtnRef.current?.focus();
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <VariationMap
              lines={opening.lines}
              progressMap={progressMap}
              activeLineId={line.id}
              onSelectLine={(lineId) => {
                onSelectLine(lineId, mode);
                setShowLineMap(false);
              }}
              onTrainLine={(lineId) => {
                onSelectLine(lineId, mode);
                setShowLineMap(false);
              }}
            />
          </div>
        </div>
      )}
    </main>
  );
}
