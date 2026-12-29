import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import {
  CURATED_OPENINGS,
  matchesFamilySearch,
  matchesLibrarySearch,
  matchesOpeningSearch,
} from '../data/openings';
import { WHITE_EXPANSION_OPENINGS } from '../data/whiteExpansion';
import { BLACK_EXPANSION_OPENINGS } from '../data/blackExpansion';
import { formatEcoRange, getCourseEcoRange, replayMoves } from './epd';
import type { LibraryEntry, LibraryMeta, OpeningFamily } from '../types/chess';

const libraryEntries = JSON.parse(
  fs.readFileSync('public/data/openings-library.json', 'utf8')
) as LibraryEntry[];
const openingFamilies = JSON.parse(
  fs.readFileSync('public/data/opening-families.json', 'utf8')
) as OpeningFamily[];
const libraryMeta = JSON.parse(
  fs.readFileSync('public/data/library-meta.json', 'utf8')
) as LibraryMeta;

test('dynamic metadata counts match generated library and family files', () => {
  assert.equal(libraryMeta.totalLines, libraryEntries.length);
  assert.equal(libraryMeta.totalFamilies, openingFamilies.length);

  const familyLineSum = openingFamilies.reduce((sum, f) => sum + f.count, 0);
  assert.equal(familyLineSum, libraryEntries.length);

  const whiteCount = CURATED_OPENINGS.filter((o) => o.side === 'white').length;
  const blackCount = CURATED_OPENINGS.filter((o) => o.side === 'black').length;
  assert.equal(whiteCount + blackCount, CURATED_OPENINGS.length);
  assert.ok(whiteCount > 0 && blackCount > 0);
});

test('every curated opening line replays legally in chess.js and has notes', () => {
  const seenOpeningIds = new Set<string>();
  const seenLineIds = new Set<string>();

  for (const opening of CURATED_OPENINGS) {
    assert.ok(!seenOpeningIds.has(opening.id), `Duplicate opening id: ${opening.id}`);
    seenOpeningIds.add(opening.id);

    // Preview FEN must load cleanly in chess.js
    const previewChess = new Chess(opening.previewFen);
    assert.ok(previewChess.fen().length > 0, `Invalid previewFen for ${opening.id}`);

    assert.ok(opening.lines.length >= 2, `Opening ${opening.id} should have at least 2 lines`);

    for (const line of opening.lines) {
      assert.ok(!seenLineIds.has(line.id), `Duplicate line id: ${line.id}`);
      seenLineIds.add(line.id);

      const replay = replayMoves(line.moves);
      assert.equal(replay.valid, true, `Illegal line ${opening.id}/${line.id}: ${replay.error ?? 'unknown'}`);
      assert.equal(replay.steps.length, line.moves.length);

      // Every player move should have an EPD or line-level note
      const playerColor = opening.side === 'white' ? 'w' : 'b';
      for (let i = 0; i < replay.steps.length; i++) {
        if (replay.steps[i].color === playerColor) {
          const hasNote = Boolean(opening.notes?.[replay.steps[i].epdAfter] || line.moveNotes?.[i]);
          assert.equal(
            hasNote,
            true,
            `Missing explanation note on player move ${line.moves[i]} (ply ${i + 1}) in ${opening.id}/${line.id}`
          );
        }
      }
    }
  }
});

test('all expansion courses are flagged needsReview and match Lichess sourceName & starting moves', () => {
  const byName = new Map<string, LibraryEntry[]>();
  for (const entry of libraryEntries) {
    const list = byName.get(entry.name) ?? [];
    list.push(entry);
    byName.set(entry.name, list);
  }

  const expansion = [...WHITE_EXPANSION_OPENINGS, ...BLACK_EXPANSION_OPENINGS];
  for (const course of expansion) {
    assert.equal(course.needsReview, true, `Expansion course ${course.id} must be flagged needsReview`);
    for (const line of course.lines) {
      assert.ok(line.sourceName, `Line ${course.id}/${line.id} must declare a Lichess sourceName`);
      const matches = byName.get(line.sourceName);
      assert.ok(
        matches && matches.length > 0,
        `sourceName "${line.sourceName}" for ${course.id}/${line.id} not found verbatim in openings-library.json`
      );
      const exactPrefixMatch = matches.some((entry) => {
        if (entry.moves.length > line.moves.length) return false;
        return entry.moves.every((mv, i) => line.moves[i] === mv);
      });
      assert.equal(
        exactPrefixMatch,
        true,
        `Moves for ${course.id}/${line.id} do not start with Lichess entry "${line.sourceName}"`
      );
    }
  }
});

test('ECO ranges are derived from each course’s lines', () => {
  assert.equal(formatEcoRange(['C53', 'C51', 'C57', 'C53']), 'C51–C57');
  assert.equal(formatEcoRange(['D01', 'D01']), 'D01');

  for (const opening of CURATED_OPENINGS) {
    const expected = formatEcoRange(opening.lines.map((l) => l.eco));
    assert.equal(getCourseEcoRange(opening), expected);
  }
});

test('Petroff and Jobava London aliases resolve properly in curated and library search', () => {
  const curatedPetroff = CURATED_OPENINGS.filter((o) => matchesOpeningSearch(o, 'Petroff'));
  assert.ok(curatedPetroff.some((o) => o.name === "Petrov's Defense"));

  const curatedJobava = CURATED_OPENINGS.filter((o) => matchesOpeningSearch(o, 'Jobava London'));
  assert.ok(
    curatedJobava.some((o) => o.name.includes('Rapport-Jobava System') && o.eco === 'D01')
  );

  const libPetroff = libraryEntries.filter((e) => matchesLibrarySearch(e, 'Petroff'));
  assert.ok(libPetroff.some((e) => e.opening === "Petrov's Defense"));

  const libJobava = libraryEntries.filter((e) => matchesLibrarySearch(e, 'Jobava London'));
  assert.ok(libJobava.some((e) => e.opening === 'Rapport-Jobava System' && e.eco === 'D01'));

  const famPetroff = openingFamilies.filter((f) => matchesFamilySearch(f, 'Petroff'));
  assert.ok(famPetroff.some((f) => f.opening === "Petrov's Defense"));
  assert.ok(!famPetroff.some((f) => f.opening === "King's Gambit"));

  const famJobava = openingFamilies.filter((f) => matchesFamilySearch(f, 'Jobava London'));
  assert.ok(famJobava.some((f) => f.opening === 'Rapport-Jobava System' && f.eco === 'D01'));
});

test('Library groups Accepted and Declined families under Queen’s Gambit and King’s Gambit', () => {
  const qg = openingFamilies.find((f) => f.opening === "Queen's Gambit");
  assert.ok(qg, "Queen's Gambit parent family should exist");
  assert.ok((qg.acceptedCount ?? 0) > 0, "Queen's Gambit should include Accepted lines");
  assert.ok((qg.declinedCount ?? 0) > 0, "Queen's Gambit should include Declined lines");
  assert.equal(qg.count, (qg.mainCount ?? 0) + (qg.acceptedCount ?? 0) + (qg.declinedCount ?? 0));

  const kg = openingFamilies.find((f) => f.opening === "King's Gambit");
  assert.ok(kg, "King's Gambit parent family should exist");
  assert.ok((kg.acceptedCount ?? 0) > 0, "King's Gambit should include Accepted lines");
  assert.ok((kg.declinedCount ?? 0) > 0, "King's Gambit should include Declined lines");
  assert.equal(kg.count, (kg.mainCount ?? 0) + (kg.acceptedCount ?? 0) + (kg.declinedCount ?? 0));

  assert.equal(
    openingFamilies.some((f) => f.opening === "Queen's Gambit Accepted" || f.opening === "Queen's Gambit Declined"),
    false
  );
  assert.equal(
    openingFamilies.some((f) => f.opening === "King's Gambit Accepted" || f.opening === "King's Gambit Declined"),
    false
  );
});

test('generated Lichess openings-library.json spot checks replay legally', () => {
  assert.ok(libraryEntries.length > 0);
  for (const idx of [0, Math.floor(libraryEntries.length / 2), libraryEntries.length - 1]) {
    const res = replayMoves(libraryEntries[idx].moves);
    assert.equal(res.valid, true, `Library entry ${libraryEntries[idx].name} failed replay`);
    assert.equal(res.finalEpd, libraryEntries[idx].epd);
  }
});

