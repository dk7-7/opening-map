import { WHITE_OPENINGS } from './whiteOpenings';
import { WHITE_EXPANSION_OPENINGS } from './whiteExpansion';
import { BLACK_OPENINGS } from './blackOpenings';
import { BLACK_EXPANSION_OPENINGS } from './blackExpansion';
import { getCourseEcoRange, replayMoves } from '../chess/epd';
import type {
  LibraryEntry,
  LibraryMeta,
  OpeningCourse,
  OpeningFamily,
  OpeningLine,
  PositionNote,
} from '../types/chess';

/** Build EPD-indexed shared notes from all curated lines so transpositions share one explanation */
function attachSharedEpdNotes(courses: OpeningCourse[]): OpeningCourse[] {
  const globalNotes: Record<string, PositionNote> = {};

  for (const course of courses) {
    for (const line of course.lines) {
      const replay = replayMoves(line.moves);
      if (!replay.valid) continue;
      if (!line.moveNotes) continue;
      for (const [idxStr, note] of Object.entries(line.moveNotes)) {
        const idx = Number(idxStr);
        const step = replay.steps[idx];
        if (!step) continue;
        if (!globalNotes[step.epdAfter]) {
          globalNotes[step.epdAfter] = {
            epd: step.epdAfter,
            title: note.title,
            note: note.note,
            arrows: note.arrows,
            needsReview: note.needsReview ?? line.needsReview,
          };
        }
      }
    }
  }

  return courses.map((course) => {
    const courseNotes: Record<string, PositionNote> = { ...globalNotes };
    return {
      ...course,
      notes: courseNotes,
    };
  });
}

export const CURATED_OPENINGS: OpeningCourse[] = attachSharedEpdNotes([
  ...WHITE_OPENINGS,
  ...WHITE_EXPANSION_OPENINGS,
  ...BLACK_OPENINGS,
  ...BLACK_EXPANSION_OPENINGS,
]);

export function getOpeningById(id: string): OpeningCourse | undefined {
  return CURATED_OPENINGS.find((o) => o.id === id);
}

export function getLineById(openingId: string, lineId: string): { opening: OpeningCourse; line: OpeningLine } | undefined {
  const opening = getOpeningById(openingId);
  if (!opening) return undefined;
  const line = opening.lines.find((l) => l.id === lineId);
  if (!line) return undefined;
  return { opening, line };
}

export function getAllCuratedLines(): OpeningLine[] {
  return CURATED_OPENINGS.flatMap((o) => o.lines);
}

function normalizeQuery(text: string): string {
  return text.trim().toLowerCase().replace(/[’']/g, "'");
}

function expandSearchTerms(query: string): string[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  const terms = new Set<string>([q]);
  if (q.includes('petroff')) terms.add(q.replace(/petroff/g, 'petrov'));
  if (q.includes('petrov')) terms.add(q.replace(/petrov/g, 'petroff'));
  if (q.includes('jobava london')) terms.add('rapport-jobava');
  if (q.includes('rapport-jobava')) terms.add('jobava london');
  if (q.includes('grunfeld')) terms.add(q.replace(/grunfeld/g, 'grünfeld'));
  if (q.includes('grünfeld')) terms.add(q.replace(/grünfeld/g, 'grunfeld'));
  if (q.includes('reti')) terms.add(q.replace(/reti/g, 'réti'));
  if (q.includes('réti')) terms.add(q.replace(/réti/g, 'reti'));
  return Array.from(terms);
}

/** Alias-aware search matcher for curated opening courses */
export function matchesOpeningSearch(opening: OpeningCourse, query: string): boolean {
  const terms = expandSearchTerms(query);
  if (terms.length === 0) return true;
  const ecoRange = getCourseEcoRange(opening).toLowerCase();
  const haystack = [
    opening.name,
    opening.family,
    opening.eco,
    ecoRange,
    opening.description,
    ...(opening.aliases ?? []),
    ...opening.lines.flatMap((l) => [l.name, l.eco, l.sourceName ?? '']),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[’']/g, "'");

  return terms.some((t) => haystack.includes(t));
}

/** Alias-aware search matcher for Lichess library entries */
export function matchesLibrarySearch(entry: LibraryEntry, query: string): boolean {
  const terms = expandSearchTerms(query);
  if (terms.length === 0) return true;
  const haystack = [
    entry.name,
    entry.opening,
    entry.parentOpening ?? '',
    entry.branch ?? '',
    entry.eco,
    entry.pgn,
    ...(entry.aliases ?? []),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[’']/g, "'");

  return terms.some((t) => haystack.includes(t));
}

/** Alias-aware search matcher for grouped parent opening families */
export function matchesFamilySearch(family: OpeningFamily, query: string): boolean {
  const terms = expandSearchTerms(query);
  if (terms.length === 0) return true;
  const haystack = [
    family.opening,
    family.eco,
    family.ecoRange ?? '',
    ...(family.aliases ?? []),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[’']/g, "'");

  return terms.some((t) => haystack.includes(t));
}

let libraryCachePromise: Promise<LibraryEntry[]> | null = null;
let metaCachePromise: Promise<LibraryMeta> | null = null;
let familiesCachePromise: Promise<OpeningFamily[]> | null = null;

/** Lazily load the full Lichess CC0 opening library JSON */
export function loadOpeningLibrary(): Promise<LibraryEntry[]> {
  if (!libraryCachePromise) {
    libraryCachePromise = fetch('/data/openings-library.json')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load opening library');
        return res.json() as Promise<LibraryEntry[]>;
      })
      .catch((err) => {
        libraryCachePromise = null;
        throw err;
      });
  }
  return libraryCachePromise;
}

/** Lazily load computed counts for the full opening library */
export function loadLibraryMeta(): Promise<LibraryMeta> {
  if (!metaCachePromise) {
    metaCachePromise = fetch('/data/library-meta.json')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load library metadata');
        return res.json() as Promise<LibraryMeta>;
      })
      .catch((err) => {
        metaCachePromise = null;
        throw err;
      });
  }
  return metaCachePromise;
}

/** Lazily load grouped parent opening families (Accepted/Declined merged under parent) */
export function loadOpeningFamilies(): Promise<OpeningFamily[]> {
  if (!familiesCachePromise) {
    familiesCachePromise = fetch('/data/opening-families.json')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load opening families');
        return res.json() as Promise<OpeningFamily[]>;
      })
      .catch((err) => {
        familiesCachePromise = null;
        throw err;
      });
  }
  return familiesCachePromise;
}

/** Convert any Lichess library entry into a temporary trainable OpeningCourse/Line (moves-only mode) */
export function libraryEntryToCourse(entry: LibraryEntry): OpeningCourse {
  const replay = replayMoves(entry.moves);
  const openingId = `lib-${entry.id}`;
  const line: OpeningLine = {
    id: `lib-line-${entry.id}`,
    openingId,
    name: entry.variation ? `${entry.variation}${entry.subvariation ? ` · ${entry.subvariation}` : ''}` : entry.name,
    variation: entry.variation || entry.opening,
    subvariation: entry.subvariation || undefined,
    eco: entry.eco,
    side: entry.side,
    moves: entry.moves,
    description: `${entry.eco} · ${entry.name}`,
  };

  // Reuse EPD notes from curated courses wherever positions overlap!
  const sharedNotes: Record<string, PositionNote> = {};
  for (const c of CURATED_OPENINGS) {
    if (c.notes) {
      Object.assign(sharedNotes, c.notes);
    }
  }

  return {
    id: openingId,
    name: entry.opening,
    eco: entry.eco,
    side: entry.side,
    family: entry.parentOpening ?? entry.opening,
    aliases: entry.aliases,
    category: entry.eco.startsWith('A')
      ? 'flank'
      : entry.eco.startsWith('B')
        ? 'semi-open'
        : entry.eco.startsWith('C')
          ? 'open'
          : entry.eco.startsWith('D')
            ? 'closed'
            : 'indian',
    description: `From the public-domain Lichess opening database (${entry.eco}). Play through every move to practice this named variation.`,
    keyIdea: entry.name,
    previewFen: replay.valid ? replay.finalFen : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    lines: [line],
    notes: sharedNotes,
  };
}

