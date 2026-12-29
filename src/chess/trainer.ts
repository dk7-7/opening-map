import { Chess } from 'chess.js';
import type {
  AppRoute,
  LineProgress,
  LineStatus,
  OpeningLine,
  TrainingMode,
  VariationNode,
} from '../types/chess';
import { getLineStatus } from './sm2';

export interface MoveCheckResult {
  kind: 'correct' | 'wrong' | 'illegal';
  playedSan?: string;
  playedFrom?: string;
  playedTo?: string;
  expectedSan: string;
  expectedFrom: string;
  expectedTo: string;
  fenAfter?: string;
  isCapture?: boolean;
  isCastle?: boolean;
  isCheck?: boolean;
}

/** Check a user's attempted move (sourceSquare -> targetSquare) against the expected SAN move at current FEN */
export function checkUserMove(
  fen: string,
  expectedSan: string,
  from: string,
  to: string,
  promotion: string = 'q'
): MoveCheckResult {
  const expectedChess = new Chess(fen);
  let expectedMove;
  try {
    expectedMove = expectedChess.move(expectedSan);
  } catch {
    return {
      kind: 'illegal',
      expectedSan,
      expectedFrom: '',
      expectedTo: '',
    };
  }
  if (!expectedMove) {
    return {
      kind: 'illegal',
      expectedSan,
      expectedFrom: '',
      expectedTo: '',
    };
  }

  const attemptChess = new Chess(fen);
  let playedMove;
  try {
    playedMove = attemptChess.move({ from, to, promotion });
  } catch {
    return {
      kind: 'illegal',
      expectedSan: expectedMove.san,
      expectedFrom: expectedMove.from,
      expectedTo: expectedMove.to,
    };
  }

  if (!playedMove) {
    return {
      kind: 'illegal',
      expectedSan: expectedMove.san,
      expectedFrom: expectedMove.from,
      expectedTo: expectedMove.to,
    };
  }

  if (playedMove.san === expectedMove.san) {
    return {
      kind: 'correct',
      playedSan: playedMove.san,
      playedFrom: playedMove.from,
      playedTo: playedMove.to,
      expectedSan: expectedMove.san,
      expectedFrom: expectedMove.from,
      expectedTo: expectedMove.to,
      fenAfter: attemptChess.fen(),
      isCapture: playedMove.captured !== undefined,
      isCastle: playedMove.isKingsideCastle() || playedMove.isQueensideCastle(),
      isCheck: attemptChess.isCheck(),
    };
  }

  return {
    kind: 'wrong',
    playedSan: playedMove.san,
    playedFrom: playedMove.from,
    playedTo: playedMove.to,
    expectedSan: expectedMove.san,
    expectedFrom: expectedMove.from,
    expectedTo: expectedMove.to,
    fenAfter: attemptChess.fen(),
    isCapture: playedMove.captured !== undefined,
    isCastle: playedMove.isKingsideCastle() || playedMove.isQueensideCastle(),
    isCheck: attemptChess.isCheck(),
  };
}

/** Return algebraic move text like "1. e4 e5 2. Nf3" */
export function formatMoveSequence(moves: string[], maxPlies?: number): string {
  const slice = maxPlies ? moves.slice(0, maxPlies) : moves;
  const parts: string[] = [];
  for (let i = 0; i < slice.length; i += 2) {
    const moveNo = Math.floor(i / 2) + 1;
    const white = slice[i];
    const black = slice[i + 1];
    parts.push(black ? `${moveNo}. ${white} ${black}` : `${moveNo}. ${white}`);
  }
  return parts.join(' ');
}

/** Format a single ply index (0-based) into "3. Bc4" or "3... Bc5" */
export function formatSingleMove(san: string, plyIndex: number): string {
  const moveNo = Math.floor(plyIndex / 2) + 1;
  return plyIndex % 2 === 0 ? `${moveNo}. ${san}` : `${moveNo}... ${san}`;
}

/** Combine line statuses into a single aggregate status for parent tree nodes */
function aggregateStatus(statuses: LineStatus[]): LineStatus {
  if (statuses.includes('weak')) return 'weak';
  if (statuses.includes('due')) return 'due';
  if (statuses.every((s) => s === 'learned')) return 'learned';
  if (statuses.includes('learned')) return 'due';
  return 'new';
}

/**
 * Build a clickable move-prefix variation tree for an opening's lines.
 * Collapses single-line common trunk into a compact root header, then branches cleanly.
 */
export function buildVariationTree(
  lines: OpeningLine[],
  progressMap: Record<string, LineProgress>,
  now: Date = new Date()
): VariationNode[] {
  if (lines.length === 0) return [];

  interface TempNode {
    id: string;
    moveSan: string;
    ply: number;
    lineIds: string[];
    exactLineId?: string;
    children: Map<string, TempNode>;
  }

  const rootChildren = new Map<string, TempNode>();

  for (const line of lines) {
    let cursor = rootChildren;
    let prefix = '';
    for (let i = 0; i < line.moves.length; i++) {
      const san = line.moves[i];
      prefix = prefix ? `${prefix}_${san}` : san;
      let node = cursor.get(san);
      if (!node) {
        node = {
          id: `${line.openingId}:${prefix}`,
          moveSan: san,
          ply: i + 1,
          lineIds: [],
          children: new Map(),
        };
        cursor.set(san, node);
      }
      node.lineIds.push(line.id);
      if (i === line.moves.length - 1) {
        node.exactLineId = line.id;
      }
      cursor = node.children;
    }
  }

  const lineById = new Map(lines.map((l) => [l.id, l]));

  const convert = (node: TempNode): VariationNode => {
    const childList = Array.from(node.children.values()).map(convert);
    const statuses = node.lineIds.map((id) => getLineStatus(progressMap[id], now));
    const exactLine = node.exactLineId ? lineById.get(node.exactLineId) : undefined;
    const moveLabel = formatSingleMove(node.moveSan, node.ply - 1);
    const label = exactLine ? `${moveLabel} — ${exactLine.variation}${exactLine.subvariation ? `, ${exactLine.subvariation}` : ''}` : moveLabel;

    return {
      id: node.id,
      label,
      moveSan: node.moveSan,
      ply: node.ply,
      lineIds: node.lineIds,
      exactLineId: node.exactLineId,
      status: aggregateStatus(statuses),
      children: childList,
    };
  };

  return Array.from(rootChildren.values()).map(convert);
}

/** Parse URL hash into an AppRoute so every opening/variation has a shareable URL */
export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  if (!cleaned) return { view: 'home' };

  const [pathPart, queryPart] = cleaned.split('?');
  const params = new URLSearchParams(queryPart ?? '');
  const segments = pathPart.split('/').filter(Boolean).map(decodeURIComponent);

  if (segments[0] === 'library') {
    return {
      view: 'library',
      query: params.get('q') ?? undefined,
      ecoGroup: params.get('eco') ?? undefined,
    };
  }
  if (segments[0] === 'review') {
    return { view: 'review' };
  }
  if (segments[0] === 'opening' && segments[1]) {
    const tabParam = params.get('tab');
    const tab = tabParam === 'variations' || tabParam === 'explorer' ? tabParam : 'map';
    const lineId = segments[2] === 'line' && segments[3] ? segments[3] : params.get('line') ?? undefined;
    return { view: 'opening', openingId: segments[1], tab, lineId };
  }
  if (segments[0] === 'train' && segments[1] && segments[2]) {
    const modeParam = params.get('mode') ?? segments[3];
    const mode: TrainingMode = modeParam === 'practice' || modeParam === 'drill' ? modeParam : 'learn';
    const sourceParam = params.get('source');
    const source = sourceParam === 'review' || sourceParam === 'drill' ? sourceParam : 'opening';
    return { view: 'train', openingId: segments[1], lineId: segments[2], mode, source };
  }
  return { view: 'home' };
}

/** Serialize an AppRoute into a clean shareable hash URL */
export function buildHashRoute(route: AppRoute): string {
  switch (route.view) {
    case 'home':
      return '#/';
    case 'library': {
      const params = new URLSearchParams();
      if (route.query) params.set('q', route.query);
      if (route.ecoGroup) params.set('eco', route.ecoGroup);
      const qs = params.toString();
      return qs ? `#/library?${qs}` : '#/library';
    }
    case 'review':
      return '#/review';
    case 'opening': {
      const base = route.lineId
        ? `#/opening/${encodeURIComponent(route.openingId)}/line/${encodeURIComponent(route.lineId)}`
        : `#/opening/${encodeURIComponent(route.openingId)}`;
      const params = new URLSearchParams();
      if (route.tab && route.tab !== 'map') params.set('tab', route.tab);
      const qs = params.toString();
      return qs ? `${base}?${qs}` : base;
    }
    case 'train': {
      const params = new URLSearchParams();
      params.set('mode', route.mode);
      if (route.source && route.source !== 'opening') params.set('source', route.source);
      return `#/train/${encodeURIComponent(route.openingId)}/${encodeURIComponent(route.lineId)}?${params.toString()}`;
    }
  }
}

/** Choose a practical drill queue mixing due/weak lines first, then new lines */
export function buildDrillQueue(
  lines: OpeningLine[],
  progressMap: Record<string, LineProgress>,
  now: Date = new Date()
): OpeningLine[] {
  const statusWeight: Record<LineStatus, number> = {
    weak: 0,
    due: 1,
    new: 2,
    learned: 3,
  };
  return [...lines].sort((a, b) => {
    const sa = statusWeight[getLineStatus(progressMap[a.id], now)];
    const sb = statusWeight[getLineStatus(progressMap[b.id], now)];
    if (sa !== sb) return sa - sb;
    return (progressMap[a.id]?.intervalDays ?? 0) - (progressMap[b.id]?.intervalDays ?? 0);
  });
}
