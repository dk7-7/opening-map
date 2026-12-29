import { defaultPieces } from 'react-chessboard';
import type { Side } from '../types/chess';
import { getBoardPalette, type BoardTheme } from '../utils/storage';

interface MiniBoardProps {
  fen: string;
  orientation?: Side;
  boardTheme?: BoardTheme;
  appTheme?: 'light' | 'dark';
  highlightMove?: { from: string; to: string } | null;
  className?: string;
}

const FEN_TO_PIECE_KEY: Record<string, string> = {
  K: 'wK',
  Q: 'wQ',
  R: 'wR',
  B: 'wB',
  N: 'wN',
  P: 'wP',
  k: 'bK',
  q: 'bQ',
  r: 'bR',
  b: 'bB',
  n: 'bN',
  p: 'bP',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function parseBoard(fen: string): (string | null)[][] {
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  return rows.map((row) => {
    const squares: (string | null)[] = [];
    for (const ch of row) {
      const n = Number(ch);
      if (Number.isInteger(n) && n > 0) {
        for (let i = 0; i < n; i++) squares.push(null);
      } else {
        squares.push(ch);
      }
    }
    return squares;
  });
}

/** Crisp SVG Staunton mini chessboard thumbnail supporting sage/classic themes and move highlighting */
export function MiniBoard({
  fen,
  orientation = 'white',
  boardTheme = 'sage',
  appTheme = 'dark',
  highlightMove,
  className = '',
}: MiniBoardProps) {
  const board = parseBoard(fen);
  const palette = getBoardPalette(boardTheme, appTheme);
  const cells: { key: string; square: string; isLight: boolean; pieceKey: string | null }[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const srcR = orientation === 'white' ? r : 7 - r;
      const srcC = orientation === 'white' ? c : 7 - c;
      const piece = board[srcR]?.[srcC] ?? null;
      const pieceKey = piece ? FEN_TO_PIECE_KEY[piece] ?? null : null;
      const isLight = (srcR + srcC) % 2 === 0;
      const square = `${FILES[srcC]}${8 - srcR}`;
      cells.push({ key: `${r}-${c}`, square, isLight, pieceKey });
    }
  }

  return (
    <div
      aria-hidden="true"
      className={`grid grid-cols-8 grid-rows-8 aspect-square overflow-hidden rounded-lg border border-[var(--border-strong)]/80 shadow-xs select-none ${className}`}
    >
      {cells.map((cell) => {
        const PieceSvg = cell.pieceKey ? defaultPieces[cell.pieceKey] : null;
        const isFrom = highlightMove?.from === cell.square;
        const isTo = highlightMove?.to === cell.square;
        const baseColor = cell.isLight ? palette.light : palette.dark;

        return (
          <div
            key={cell.key}
            className="relative flex items-center justify-center"
            style={{ backgroundColor: baseColor }}
          >
            {(isFrom || isTo) && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  backgroundColor: isTo
                    ? 'rgba(52, 211, 153, 0.42)'
                    : 'rgba(251, 191, 36, 0.32)',
                }}
              />
            )}
            {PieceSvg && (
              <div className="relative z-10 h-full w-full">
                <PieceSvg svgStyle={{ width: '100%', height: '100%' }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
