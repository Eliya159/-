import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRankedDailyLadder,
  computeModifierScoreMult,
  computeUpdatedStreak,
  createSeededRng,
  generateDailyRivals,
  getActiveStreakCount,
  getPrevUtcDateKey,
  hashDateToSeed,
  pickDailyModifiers,
} from './daily';
import { applyBossPhaseDamage, computeBrickScore, getBossBarMaxHps } from './physics';

test('hashDateToSeed and PRNG are deterministic for the same UTC date', () => {
  const s1 = hashDateToSeed('2026-12-24');
  const s2 = hashDateToSeed('2026-12-24');
  const s3 = hashDateToSeed('2026-12-25');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const r1 = createSeededRng(s1);
  const r2 = createSeededRng(s2);
  assert.deepEqual([r1(), r1(), r1()], [r2(), r2(), r2()]);
});

test('pickDailyModifiers returns 3 non-conflicting modifiers across distinct slots', () => {
  const mods = pickDailyModifiers(hashDateToSeed('2026-12-24'));
  assert.equal(mods.length, 3);
  const slots = new Set(mods.map((m) => m.slot));
  assert.deepEqual(slots, new Set(['pace', 'hazard', 'arsenal']));
  assert.ok(computeModifierScoreMult(mods) > 1);
});

test('generateDailyRivals returns 10 sorted deterministic rivals', () => {
  const seed = hashDateToSeed('2026-12-24');
  const a = generateDailyRivals(seed);
  const b = generateDailyRivals(seed);
  assert.equal(a.length, 10);
  assert.deepEqual(a, b);
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i - 1].score >= a[i].score);
  }
});

test('buildRankedDailyLadder computes exact player rank and gap to next rival', () => {
  const rivals = [
    { id: 'r1', name: 'A', score: 20000, stage: 6, bossesDefeated: 1 },
    { id: 'r2', name: 'B', score: 10000, stage: 4, bossesDefeated: 0 },
  ];

  const mid = buildRankedDailyLadder(rivals, 15000, 5, 1);
  assert.equal(mid.rank, 2);
  assert.equal(mid.nextRivalGap, 5000);

  const top = buildRankedDailyLadder(rivals, 25000, 7, 1);
  assert.equal(top.rank, 1);
  assert.equal(top.nextRivalGap, 0);
});

test('streak continuity increments on consecutive days, holds same day, and resets after gap', () => {
  assert.equal(getPrevUtcDateKey('2026-12-24'), '2026-12-23');
  const s1 = computeUpdatedStreak({ currentStreak: 0, bestStreak: 0, lastPlayedDate: null }, '2026-12-22');
  assert.equal(s1.currentStreak, 1);

  const same = computeUpdatedStreak(s1, '2026-12-22');
  assert.equal(same.currentStreak, 1);

  const next = computeUpdatedStreak(same, '2026-12-23');
  assert.equal(next.currentStreak, 2);
  assert.equal(next.bestStreak, 2);

  assert.equal(getActiveStreakCount(next, '2026-12-24'), 2);
  assert.equal(getActiveStreakCount(next, '2026-12-26'), 0);

  const broken = computeUpdatedStreak(next, '2026-12-26');
  assert.equal(broken.currentStreak, 1);
  assert.equal(broken.bestStreak, 2);
});

test('3-bar boss damage clamps cleanly at each phase boundary', () => {
  const bars = getBossBarMaxHps(5);
  assert.equal(bars.length, 3);

  // Massive hit during phase 1 stops cleanly at bar 1 = 0 and advances to phase 2
  const p2 = applyBossPhaseDamage([8, 10, 12], 1, 99);
  assert.equal(p2.phaseBroken, true);
  assert.equal(p2.defeated, false);
  assert.equal(p2.phase, 2);
  assert.deepEqual(p2.barHp, [0, 10, 12]);

  // Breaking phase 2 advances to phase 3
  const p3 = applyBossPhaseDamage(p2.barHp, p2.phase, 15);
  assert.equal(p3.phaseBroken, true);
  assert.equal(p3.defeated, false);
  assert.equal(p3.phase, 3);
  assert.deepEqual(p3.barHp, [0, 0, 12]);

  // Breaking phase 3 defeats boss
  const ko = applyBossPhaseDamage(p3.barHp, p3.phase, 12);
  assert.equal(ko.defeated, true);
  assert.equal(ko.totalHp, 0);
  assert.deepEqual(ko.barHp, [0, 0, 0]);
});

test('Fever mode multiplies brick score', () => {
  const normal = computeBrickScore(100, 1, false, false, 1);
  const fever = computeBrickScore(100, 1, false, true, 1);
  const feverDaily = computeBrickScore(100, 1, false, true, 1.3);
  assert.equal(normal, 100);
  assert.equal(fever, 150);
  assert.equal(feverDaily, 195);
});
