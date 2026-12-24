import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPaddleX,
  collectExplosionTargets,
  computeBrickScore,
  computePaddleBounce,
  countBreakableBricks,
  createMultiBallVectors,
  enforceMinVerticalSpeed,
  getBossMaxHp,
  intersectCircleRect,
  qualifiesForLeaderboard,
  reflectVelocity,
  shouldSpawnBoss,
  sortAndTrimLeaderboard,
} from './physics';
import { buildStageBricks, createBossForStage } from './levels';
import type { Brick, LeaderboardEntry } from './types';

test('intersectCircleRect detects top hit with upward normal', () => {
  const hit = intersectCircleRect(50, 95, 8, 20, 100, 60, 20);
  assert.equal(hit.hit, true);
  assert.equal(hit.ny, -1);
  assert.ok(hit.penetration > 0);
});

test('intersectCircleRect misses when separated', () => {
  const hit = intersectCircleRect(50, 70, 8, 20, 100, 60, 20);
  assert.equal(hit.hit, false);
});

test('reflectVelocity flips incoming component and ignores outgoing', () => {
  const r = reflectVelocity(100, 200, 0, -1);
  assert.equal(r.vx, 100);
  assert.equal(r.vy, -200);

  const outgoing = reflectVelocity(100, -200, 0, -1);
  assert.equal(outgoing.vx, 100);
  assert.equal(outgoing.vy, -200);
});

test('computePaddleBounce gives straight-up center and angled edges with upward vy', () => {
  const center = computePaddleBounce(400, 400, 128, 0, 500);
  assert.ok(Math.abs(center.vx) < 1);
  assert.ok(center.vy < -490);

  const rightEdge = computePaddleBounce(464, 400, 128, 0, 500);
  assert.ok(rightEdge.vx > 250);
  assert.ok(rightEdge.vy < -100);

  const leftEdge = computePaddleBounce(336, 400, 128, 0, 500);
  assert.ok(leftEdge.vx < -250);
  assert.ok(leftEdge.vy < -100);
});

test('enforceMinVerticalSpeed prevents horizontal infinite loops', () => {
  const fixed = enforceMinVerticalSpeed(500, 2, 500, 0.28);
  assert.ok(Math.abs(fixed.vy) >= 500 * 0.27);
  assert.ok(Math.abs(Math.hypot(fixed.vx, fixed.vy) - 500) < 0.01);
});

test('createMultiBallVectors produces two distinct fanned balls preserving speed', () => {
  const fanned = createMultiBallVectors(0, -480, 480);
  assert.equal(fanned.length, 2);
  assert.ok(fanned[0].vx < -80);
  assert.ok(fanned[1].vx > 80);
  for (const v of fanned) {
    assert.ok(Math.abs(Math.hypot(v.vx, v.vy) - 480) < 0.5);
  }
});

test('collectExplosionTargets catches neighbors and ignores bumpers', () => {
  const mk = (id: number, x: number, y: number, kind: Brick['kind'] = 'normal'): Brick => ({
    id,
    x,
    y,
    w: 72,
    h: 26,
    kind,
    hp: 1,
    maxHp: 1,
    color: '#fff',
    accent: '#fff',
    hitFlash: 0,
    shakeOffset: 0,
    alive: true,
  });

  const origin = mk(1, 200, 200, 'explosive');
  const near = mk(2, 279, 200);
  const bumper = mk(3, 121, 200, 'bumper');
  const far = mk(4, 600, 200);
  const hits = collectExplosionTargets(origin, [origin, near, bumper, far]);
  assert.deepEqual(hits.map((b) => b.id), [2]);
});

test('boss cadence triggers strictly every five stages and scales HP', () => {
  assert.equal(shouldSpawnBoss(1), false);
  assert.equal(shouldSpawnBoss(4), false);
  assert.equal(shouldSpawnBoss(5), true);
  assert.equal(shouldSpawnBoss(10), true);
  assert.equal(shouldSpawnBoss(12), false);
  assert.equal(shouldSpawnBoss(15), true);

  assert.ok(getBossMaxHp(10) > getBossMaxHp(5));
  const boss5 = createBossForStage(5);
  const boss10 = createBossForStage(10);
  assert.equal(boss5.tier, 1);
  assert.equal(boss10.tier, 2);
  assert.ok(boss10.maxHp > boss5.maxHp);
});

test('buildStageBricks generates breakable bricks across early and loop stages', () => {
  for (let s = 1; s <= 12; s++) {
    const bricks = buildStageBricks(s);
    assert.ok(countBreakableBricks(bricks) > 0, `Stage ${s} should have breakable bricks`);
  }
});

test('computeBrickScore scales with combo and caps multiplier cleanly', () => {
  assert.equal(computeBrickScore(100, 1), 100);
  assert.equal(computeBrickScore(100, 4), 200);
  assert.equal(computeBrickScore(100, 100), 800);
  assert.equal(computeBrickScore(100, 1, true), 125);
});

test('clampPaddleX keeps paddle fully inside play bounds', () => {
  assert.equal(clampPaddleX(10, 128, 24, 936), 88);
  assert.equal(clampPaddleX(950, 128, 24, 936), 872);
  assert.equal(clampPaddleX(480, 128, 24, 936), 480);
});

test('leaderboard sorting and qualification enforce top-10 ranking', () => {
  const entries: LeaderboardEntry[] = Array.from({ length: 10 }, (_, i) => ({
    id: `e${i}`,
    name: `P${i}`,
    score: (i + 1) * 1000,
    stage: i + 1,
    bossesDefeated: 0,
    date: '2026-01-01',
  }));

  const sorted = sortAndTrimLeaderboard(entries, 10);
  assert.equal(sorted[0].score, 10000);
  assert.equal(sorted[9].score, 1000);

  assert.equal(qualifiesForLeaderboard(500, entries, 10), false);
  assert.equal(qualifiesForLeaderboard(1500, entries, 10), true);
  assert.equal(qualifiesForLeaderboard(10, entries.slice(0, 5), 10), true);
});
