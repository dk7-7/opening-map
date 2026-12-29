import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDueLines,
  getLineStatus,
  getNextIntervalDays,
  getOpeningProgressSummary,
  recordLineResult,
} from './sm2';
import { CURATED_OPENINGS } from '../data/openings';
import { calculateCurrentStreak, computeUserStats } from './stats';

test('correct runs advance interval 1 -> 3 -> 7 -> 14 -> 30 and cap at 30', () => {
  assert.equal(getNextIntervalDays(0, false), 1);
  assert.equal(getNextIntervalDays(1, false), 3);
  assert.equal(getNextIntervalDays(3, false), 7);
  assert.equal(getNextIntervalDays(7, false), 14);
  assert.equal(getNextIntervalDays(14, false), 30);
  assert.equal(getNextIntervalDays(30, false), 30);
});

test('a mistake always resets interval to 1 day', () => {
  assert.equal(getNextIntervalDays(0, true), 1);
  assert.equal(getNextIntervalDays(3, true), 1);
  assert.equal(getNextIntervalDays(14, true), 1);
  assert.equal(getNextIntervalDays(30, true), 1);
});

test('recordLineResult updates attempts, mistakes, streak, and dueDate', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const first = recordLineResult(undefined, 'line-a', 'italian-game', 0, now);
  assert.equal(first.attempts, 1);
  assert.equal(first.streak, 1);
  assert.equal(first.intervalDays, 1);
  assert.equal(first.lastHadMistake, false);

  const second = recordLineResult(first, 'line-a', 'italian-game', 0, now);
  assert.equal(second.attempts, 2);
  assert.equal(second.streak, 2);
  assert.equal(second.intervalDays, 3);

  const missed = recordLineResult(second, 'line-a', 'italian-game', 2, now);
  assert.equal(missed.attempts, 3);
  assert.equal(missed.mistakes, 2);
  assert.equal(missed.streak, 0);
  assert.equal(missed.intervalDays, 1);
  assert.equal(missed.lastHadMistake, true);
});

test('getDueLines sorts weak lines ahead of normal due lines', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const italian = CURATED_OPENINGS[0];
  const lineA = italian.lines[0];
  const lineB = italian.lines[1];

  const progressMap = {
    [lineA.id]: {
      lineId: lineA.id,
      openingId: italian.id,
      attempts: 2,
      mistakes: 0,
      streak: 2,
      intervalDays: 1,
      dueDate: '2026-12-29T12:00:00Z',
      lastPracticedAt: '2026-12-28T12:00:00Z',
      lastHadMistake: false,
    },
    [lineB.id]: {
      lineId: lineB.id,
      openingId: italian.id,
      attempts: 2,
      mistakes: 2,
      streak: 0,
      intervalDays: 1,
      dueDate: '2026-12-30T00:00:00Z',
      lastPracticedAt: '2026-12-29T00:00:00Z',
      lastHadMistake: true,
    },
  };

  assert.equal(getLineStatus(progressMap[lineA.id], now), 'due');
  assert.equal(getLineStatus(progressMap[lineB.id], now), 'weak');

  const due = getDueLines(italian.lines, progressMap, now);
  assert.equal(due.length, 2);
  assert.equal(due[0].line.id, lineB.id);
  assert.equal(due[1].line.id, lineA.id);

  const summary = getOpeningProgressSummary(italian, progressMap, now);
  assert.equal(summary.weak, 1);
  assert.equal(summary.due, 1);
  assert.equal(summary.newCount, italian.lines.length - 2);
});

test('computeUserStats returns honest empty state and accurate streak', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const empty = computeUserStats(CURATED_OPENINGS, {}, {}, now);
  assert.equal(empty.openingsMastered, 0);
  assert.equal(empty.linesLearned, 0);
  assert.equal(empty.accuracyPercent, null);
  assert.equal(empty.currentStreakDays, 0);
  assert.equal(empty.hasActivity, false);

  const streak = calculateCurrentStreak(
    { '2026-12-26': 1, '2026-12-27': 2, '2026-12-28': 1 },
    now
  );
  assert.equal(streak, 3);
  assert.equal(calculateCurrentStreak({ '2026-12-25': 1 }, now), 0);
});

