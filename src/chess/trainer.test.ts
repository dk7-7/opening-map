import test from 'node:test';
import assert from 'node:assert/strict';
import { replayMoves, toEpd } from './epd';
import { classifyMoveSound } from './audio';
import { buildHashRoute, buildVariationTree, checkUserMove, formatMoveSequence, parseHashRoute } from './trainer';
import { CURATED_OPENINGS } from '../data/openings';

test('toEpd strips halfmove and fullmove counters so transpositions match', () => {
  const fen1 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const fen2 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 4 5';
  assert.equal(toEpd(fen1), toEpd(fen2));
});

test('checkUserMove distinguishes correct, wrong legal, and illegal moves', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const correct = checkUserMove(startFen, 'e4', 'e2', 'e4');
  assert.equal(correct.kind, 'correct');
  assert.equal(correct.playedSan, 'e4');

  const wrong = checkUserMove(startFen, 'e4', 'd2', 'd4');
  assert.equal(wrong.kind, 'wrong');
  assert.equal(wrong.playedSan, 'd4');
  assert.equal(wrong.expectedSan, 'e4');
  assert.equal(wrong.expectedFrom, 'e2');
  assert.equal(wrong.expectedTo, 'e4');

  const illegal = checkUserMove(startFen, 'e4', 'e2', 'e5');
  assert.equal(illegal.kind, 'illegal');
});

test('hash route round-trips shareable URLs accurately', () => {
  const openingRoute = { view: 'opening' as const, openingId: 'italian-game', lineId: 'italian-giuoco-piano' };
  const hash = buildHashRoute(openingRoute);
  assert.equal(hash, '#/opening/italian-game/line/italian-giuoco-piano');
  assert.deepEqual(parseHashRoute(hash), { ...openingRoute, tab: 'map' });

  const trainRoute = { view: 'train' as const, openingId: 'sicilian-defense', lineId: 'sicilian-najdorf', mode: 'practice' as const, source: 'review' as const };
  assert.deepEqual(parseHashRoute(buildHashRoute(trainRoute)), trainRoute);

  assert.deepEqual(parseHashRoute(''), { view: 'home' });
  assert.deepEqual(parseHashRoute('#/review'), { view: 'review' });
});

test('buildVariationTree groups shared Italian Game trunk into branching children', () => {
  const italian = CURATED_OPENINGS.find((o) => o.id === 'italian-game')!;
  const tree = buildVariationTree(italian.lines, {});
  assert.equal(tree.length, 1); // All Italian lines begin with 1. e4
  assert.equal(tree[0].moveSan, 'e4');
  assert.equal(tree[0].lineIds.length, italian.lines.length);
  assert.equal(formatMoveSequence(['e4', 'e5', 'Nf3']), '1. e4 e5 2. Nf3');
});

test('classifyMoveSound and replayMoves detect moves, captures, and castling', () => {
  assert.equal(classifyMoveSound({ san: 'e4' }), 'move');
  assert.equal(classifyMoveSound({ san: 'exd5', isCapture: true }), 'capture');
  assert.equal(classifyMoveSound({ san: 'O-O', isCastle: true }), 'castle');
  assert.equal(classifyMoveSound({ san: 'O-O-O' }), 'castle');
  assert.equal(classifyMoveSound({ san: 'Bxf7+', isCapture: true, isCheck: true }), 'capture');

  const line = replayMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']);
  assert.equal(line.valid, true);
  assert.equal(line.steps[0].isCastle, false);
  assert.equal(line.steps[6].isCastle, true);
  assert.equal(line.steps[6].isCapture, false);

  const castleCheck = checkUserMove(line.steps[5].fenAfter, 'O-O', 'e1', 'g1');
  assert.equal(castleCheck.kind, 'correct');
  assert.equal(castleCheck.isCastle, true);
  assert.equal(castleCheck.isCapture, false);
});

