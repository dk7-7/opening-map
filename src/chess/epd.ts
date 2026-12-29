import { Chess } from 'chess.js';
import type { OpeningLine, PlanArrow, PositionNote } from '../types/chess';

/** Normalize a FEN string into EPD (board + turn + castling + en-passant, no move clocks) */
export function toEpd(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

export interface ReplayedStep {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  epdBefore: string;
  epdAfter: string;
  color: 'w' | 'b';
  isCapture: boolean;
  isCastle: boolean;
  isCheck: boolean;
}

/** Replay a sequence of SAN moves legally from the starting position */
export function replayMoves(moves: string[]): { valid: boolean; steps: ReplayedStep[]; finalFen: string; finalEpd: string; error?: string } {
  const chess = new Chess();
  const steps: ReplayedStep[] = [];

  for (let i = 0; i < moves.length; i++) {
    const san = moves[i];
    const fenBefore = chess.fen();
    const epdBefore = toEpd(fenBefore);
    try {
      const result = chess.move(san);
      if (!result) {
        return {
          valid: false,
          steps,
          finalFen: fenBefore,
          finalEpd: epdBefore,
          error: `Illegal move "${san}" at ply ${i + 1}`,
        };
      }
      const fenAfter = chess.fen();
      steps.push({
        ply: i + 1,
        san: result.san,
        uci: `${result.from}${result.to}${result.promotion ?? ''}`,
        from: result.from,
        to: result.to,
        fenBefore,
        fenAfter,
        epdBefore,
        epdAfter: toEpd(fenAfter),
        color: result.color,
        isCapture: result.captured !== undefined,
        isCastle: result.isKingsideCastle() || result.isQueensideCastle(),
        isCheck: chess.isCheck(),
      });
    } catch (err) {
      return {
        valid: false,
        steps,
        finalFen: fenBefore,
        finalEpd: epdBefore,
        error: `Failed to play "${san}" at ply ${i + 1}: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const finalFen = chess.fen();
  return {
    valid: true,
    steps,
    finalFen,
    finalEpd: toEpd(finalFen),
  };
}

/** Compute the EPD after playing a prefix of SAN moves */
export function epdAfterMoves(moves: string[]): string {
  const chess = new Chess();
  for (const san of moves) {
    const m = chess.move(san);
    if (!m) break;
  }
  return toEpd(chess.fen());
}

/** Convert an ArrowIntent into a distinct high-contrast board arrow hex color */
export function arrowColorForIntent(intent: PlanArrow['intent'] = 'move'): string {
  switch (intent) {
    case 'plan':
      return 'rgba(37, 99, 235, 0.85)'; // royal blue
    case 'move':
      return 'rgba(5, 150, 105, 0.88)'; // emerald
    case 'hint':
      return 'rgba(217, 119, 6, 0.90)'; // amber
    case 'threat':
    case 'mistake':
      return 'rgba(220, 38, 38, 0.85)'; // crimson
    default:
      return 'rgba(37, 99, 235, 0.85)';
  }
}

/** Compute a single ECO code or range (e.g. "C51–C57") from a list of ECO codes */
export function formatEcoRange(ecos: string[]): string {
  const unique = Array.from(new Set(ecos.filter(Boolean))).sort((a, b) => a.localeCompare(b));
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];
  return `${unique[0]}–${unique[unique.length - 1]}`;
}

/** Derive a course's displayed ECO range strictly from its lines */
export function getCourseEcoRange(course: { eco: string; lines: Array<{ eco: string }> }): string {
  const range = formatEcoRange(course.lines.map((l) => l.eco));
  return range || course.eco;
}

/** Format a note lookup using EPD first (sharing notes across transpositions), then line moveNotes */
export function resolvePositionNote(
  epdAfter: string,
  line: OpeningLine,
  moveIndex: number,
  sharedNotes: Record<string, PositionNote>
): PositionNote | null {
  const epdNote = sharedNotes[epdAfter];
  if (epdNote) return epdNote;

  const lineNote = line.moveNotes?.[moveIndex];
  if (lineNote) {
    return {
      epd: epdAfter,
      title: lineNote.title,
      note: lineNote.note,
      arrows: lineNote.arrows,
      needsReview: lineNote.needsReview ?? line.needsReview,
    };
  }
  return null;
}
