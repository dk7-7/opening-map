export type Side = 'white' | 'black';

export type TrainingMode = 'learn' | 'practice' | 'drill';

export type LineStatus = 'new' | 'due' | 'weak' | 'learned';

export type ArrowIntent = 'plan' | 'move' | 'threat' | 'hint' | 'mistake';

export interface PlanArrow {
  from: string;
  to: string;
  intent?: ArrowIntent;
}

export interface PositionNote {
  epd: string;
  title: string;
  note: string;
  plan?: string;
  arrows?: PlanArrow[];
  needsReview?: boolean;
}

export interface OpeningLine {
  id: string;
  openingId: string;
  name: string;
  variation: string;
  subvariation?: string;
  eco: string;
  side: Side;
  moves: string[];
  description?: string;
  /** Exact Lichess TSV entry name this line starts from */
  sourceName?: string;
  /** Flag lines or continuations that need human review */
  needsReview?: boolean;
  reviewNote?: string;
  /** Optional move-index keyed notes overriding or supplementing EPD notes */
  moveNotes?: Record<number, { title: string; note: string; arrows?: PlanArrow[]; needsReview?: boolean }>;
}

export interface OpeningCourse {
  id: string;
  name: string;
  eco: string;
  side: Side;
  family: string;
  category: 'open' | 'semi-open' | 'closed' | 'indian' | 'flank';
  description: string;
  keyIdea: string;
  previewFen: string;
  lines: OpeningLine[];
  aliases?: string[];
  needsReview?: boolean;
  reviewNote?: string;
  /** Shared position explanations keyed by EPD so transpositions reuse notes */
  notes?: Record<string, PositionNote>;
}

export interface LineProgress {
  lineId: string;
  openingId: string;
  attempts: number;
  mistakes: number;
  streak: number;
  intervalDays: number;
  dueDate: string; // ISO date string
  lastPracticedAt: string; // ISO date string
  lastHadMistake: boolean;
}

export interface LibraryEntry {
  id: string;
  eco: string;
  name: string;
  opening: string;
  parentOpening?: string;
  branch?: 'Accepted' | 'Declined';
  variation: string;
  subvariation: string;
  pgn: string;
  moves: string[];
  epd: string;
  ply: number;
  side: Side;
  aliases?: string[];
}

export interface OpeningFamily {
  opening: string;
  eco: string;
  ecoRange?: string;
  count: number;
  mainCount?: number;
  acceptedCount?: number;
  declinedCount?: number;
  side: Side;
  aliases?: string[];
}

export interface LibraryMeta {
  totalLines: number;
  totalFamilies: number;
}

export interface ExplorerMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
}

export interface ExplorerStats {
  available: boolean;
  reason?: string;
  cached?: boolean;
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMoveStat[];
}

export interface VariationNode {
  id: string;
  label: string;
  moveSan?: string;
  ply: number;
  lineIds: string[];
  exactLineId?: string;
  status: LineStatus;
  children: VariationNode[];
}

export type AppRoute =
  | { view: 'home' }
  | { view: 'library'; query?: string; ecoGroup?: string }
  | { view: 'opening'; openingId: string; tab?: 'map' | 'variations' | 'explorer'; lineId?: string }
  | { view: 'train'; openingId: string; lineId: string; mode: TrainingMode; source?: 'opening' | 'review' | 'drill' }
  | { view: 'review' };
