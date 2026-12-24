import type { Brick, LeaderboardEntry, PowerUpType } from './types';
import { BALL_BASE_SPEED, BALL_MAX_SPEED, isBossStageNumber } from './types';

export interface CircleRectHit {
  hit: boolean;
  nx: number;
  ny: number;
  penetration: number;
  contactX: number;
  contactY: number;
}

/**
 * Exact circle vs axis-aligned bounding box collision returning the minimum
 * push-out normal and penetration depth. Handles interior overlap cleanly.
 */
export function intersectCircleRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): CircleRectHit {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));

  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq > r * r) {
    return { hit: false, nx: 0, ny: 0, penetration: 0, contactX: closestX, contactY: closestY };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    return {
      hit: true,
      nx: dx / dist,
      ny: dy / dist,
      penetration: r - dist,
      contactX: closestX,
      contactY: closestY,
    };
  }

  // Circle center is inside the rectangle — push out along shallowest axis.
  const leftDist = cx - rx;
  const rightDist = rx + rw - cx;
  const topDist = cy - ry;
  const bottomDist = ry + rh - cy;
  const minDist = Math.min(leftDist, rightDist, topDist, bottomDist);

  if (minDist === topDist) {
    return { hit: true, nx: 0, ny: -1, penetration: topDist + r, contactX: cx, contactY: ry };
  }
  if (minDist === bottomDist) {
    return { hit: true, nx: 0, ny: 1, penetration: bottomDist + r, contactX: cx, contactY: ry + rh };
  }
  if (minDist === leftDist) {
    return { hit: true, nx: -1, ny: 0, penetration: leftDist + r, contactX: rx, contactY: cy };
  }
  return { hit: true, nx: 1, ny: 0, penetration: rightDist + r, contactX: rx + rw, contactY: cy };
}

/**
 * Reflect velocity vector (vx, vy) across unit normal (nx, ny) only if
 * moving into the surface, preventing stuck double-bounces.
 */
export function reflectVelocity(
  vx: number,
  vy: number,
  nx: number,
  ny: number
): { vx: number; vy: number } {
  const dot = vx * nx + vy * ny;
  if (dot >= 0) {
    return { vx, vy };
  }
  return {
    vx: vx - 2 * dot * nx,
    vy: vy - 2 * dot * ny,
  };
}

/**
 * Compute responsive paddle bounce velocity:
 * - Hit position across paddle maps smoothly to [-68°, +68°] from straight up.
 * - Lateral paddle velocity transfers subtle spin ("english").
 * - Enforces a minimum vertical speed ratio so balls never loop horizontally.
 */
export function computePaddleBounce(
  ballX: number,
  paddleCenterX: number,
  paddleWidth: number,
  paddleVx: number,
  speed: number
): { vx: number; vy: number; offsetRatio: number } {
  const halfW = Math.max(1, paddleWidth / 2);
  const rawOffset = (ballX - paddleCenterX) / halfW;
  const offset = Math.max(-1, Math.min(1, rawOffset));

  // Slight curve for crisp center control and sharp edge shots.
  const curved = Math.sign(offset) * Math.pow(Math.abs(offset), 1.08);
  const maxAngle = (66 * Math.PI) / 180; // radians from vertical
  const spinBias = Math.max(-0.22, Math.min(0.22, paddleVx / 1600));
  const angle = Math.max(-1.22, Math.min(1.22, curved * maxAngle + spinBias));

  const targetSpeed = Math.max(BALL_BASE_SPEED * 0.65, Math.min(BALL_MAX_SPEED, speed));
  let vx = Math.sin(angle) * targetSpeed;
  let vy = -Math.cos(angle) * targetSpeed;

  const clamped = enforceMinVerticalSpeed(vx, vy, targetSpeed, 0.28);
  vx = clamped.vx;
  vy = clamped.vy > 0 ? -clamped.vy : clamped.vy;

  return { vx, vy, offsetRatio: offset };
}

/**
 * Ensure |vy| >= speed * minRatio so balls never get stuck bouncing endlessly
 * between the left and right walls.
 */
export function enforceMinVerticalSpeed(
  vx: number,
  vy: number,
  speed: number,
  minRatio = 0.24
): { vx: number; vy: number } {
  const mag = Math.hypot(vx, vy);
  const target = speed > 0 ? speed : mag || BALL_BASE_SPEED;
  if (mag < 0.0001) {
    return { vx: 0, vy: -target };
  }
  const nx = vx / mag;
  const ny = vy / mag;
  const minAbsY = Math.max(0.1, Math.min(0.75, minRatio));

  if (Math.abs(ny) >= minAbsY) {
    return { vx: nx * target, vy: ny * target };
  }

  const signY = ny < 0 ? -1 : ny > 0 ? 1 : -1;
  const signX = nx < 0 ? -1 : 1;
  const newY = signY * minAbsY;
  const newX = signX * Math.sqrt(Math.max(0, 1 - minAbsY * minAbsY));
  return { vx: newX * target, vy: newY * target };
}

/**
 * Target base ball speed scaling gently with stage number.
 */
export function getStageBallSpeed(stage: number): number {
  const scaled = BALL_BASE_SPEED + (Math.max(1, stage) - 1) * 18;
  return Math.min(BALL_MAX_SPEED - 80, scaled);
}

/**
 * Boss max HP scaling every 5 stages, split into 3 distinct phase bars.
 */
export function getBossBarMaxHps(stage: number): [number, number, number] {
  const tier = Math.max(1, Math.floor(stage / 5));
  const bar1 = 8 + (tier - 1) * 4;
  const bar2 = 10 + (tier - 1) * 5;
  const bar3 = 12 + (tier - 1) * 6;
  return [bar1, bar2, bar3];
}

export function getBossMaxHp(stage: number): number {
  const [b1, b2, b3] = getBossBarMaxHps(stage);
  return b1 + b2 + b3;
}

export interface BossDamageResult {
  barHp: [number, number, number];
  phase: 1 | 2 | 3;
  totalHp: number;
  phaseBroken: boolean;
  defeated: boolean;
}

/**
 * Applies damage strictly to the boss's active health bar, clamping excess
 * damage at each bar boundary so every phase break plays cleanly.
 */
export function applyBossPhaseDamage(
  barHp: [number, number, number],
  phase: 1 | 2 | 3,
  dmg: number
): BossDamageResult {
  const next: [number, number, number] = [barHp[0], barHp[1], barHp[2]];
  const idx = phase - 1;
  const applied = Math.max(0, dmg);

  next[idx] = Math.max(0, next[idx] - applied);
  let nextPhase: 1 | 2 | 3 = phase;
  let phaseBroken = false;
  let defeated = false;

  if (next[idx] <= 0) {
    if (phase < 3) {
      nextPhase = (phase + 1) as 1 | 2 | 3;
      phaseBroken = true;
    } else {
      defeated = true;
    }
  }

  return {
    barHp: next,
    phase: nextPhase,
    totalHp: next[0] + next[1] + next[2],
    phaseBroken,
    defeated,
  };
}

/**
 * Score earned for breaking a brick or hitting a boss, scaled by combo,
 * optional Fever mode, and daily modifier bonus multiplier.
 */
export function computeBrickScore(
  basePoints: number,
  combo: number,
  isExplosiveChain = false,
  feverActive = false,
  extraMult = 1
): number {
  const mult = Math.min(8, 1 + Math.floor(Math.max(0, combo - 1) / 3));
  const chainBonus = isExplosiveChain ? 1.25 : 1;
  const feverBonus = feverActive ? 1.5 : 1;
  return Math.round(basePoints * mult * chainBonus * feverBonus * extraMult);
}

/**
 * Rotate a velocity vector to produce a fan of new balls for Multi-Ball.
 */
export function createMultiBallVectors(
  vx: number,
  vy: number,
  speed: number
): Array<{ vx: number; vy: number }> {
  const baseAngle = Math.atan2(vy, vx);
  const spread = 0.34; // ~19.5 degrees
  return [baseAngle - spread, baseAngle + spread].map((ang) => {
    const rawVx = Math.cos(ang) * speed;
    const rawVy = Math.sin(ang) * speed;
    return enforceMinVerticalSpeed(rawVx, rawVy, speed, 0.28);
  });
}

/**
 * Find bricks caught in an explosive brick's 3x3 blast radius (chain-safe).
 */
export function collectExplosionTargets(
  origin: Brick,
  allBricks: Brick[],
  radiusX = 112,
  radiusY = 66
): Brick[] {
  const ox = origin.x + origin.w / 2;
  const oy = origin.y + origin.h / 2;
  const hit: Brick[] = [];

  for (const b of allBricks) {
    if (!b.alive || b.id === origin.id || b.kind === 'bumper') continue;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    if (Math.abs(bx - ox) <= radiusX && Math.abs(by - oy) <= radiusY) {
      hit.push(b);
    }
  }
  return hit;
}

/**
 * Count how many destructible bricks remain to clear the stage.
 */
export function countBreakableBricks(bricks: Brick[]): number {
  let count = 0;
  for (const b of bricks) {
    if (b.alive && b.kind !== 'bumper') count++;
  }
  return count;
}

/**
 * Clamp a paddle center X inside the arena walls given its current width.
 */
export function clampPaddleX(
  centerX: number,
  paddleW: number,
  playLeft: number,
  playRight: number
): number {
  const half = paddleW / 2;
  return Math.max(playLeft + half, Math.min(playRight - half, centerX));
}

/**
 * Weighted random power-up selector favoring Multi-Ball and Laser so the
 * signature arcade power-ups appear frequently and feel rewarding.
 */
export function pickPowerUp(rand = Math.random()): PowerUpType {
  if (rand < 0.28) return 'multi';
  if (rand < 0.52) return 'laser';
  if (rand < 0.68) return 'wide';
  if (rand < 0.82) return 'shield';
  if (rand < 0.92) return 'slow';
  return 'life';
}

/**
 * Sort leaderboard descending by score (tie-break by higher stage), capped to limit.
 */
export function sortAndTrimLeaderboard(
  entries: LeaderboardEntry[],
  limit = 10
): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.stage !== a.stage) return b.stage - a.stage;
      return b.bossesDefeated - a.bossesDefeated;
    })
    .slice(0, limit);
}

/**
 * Whether a score qualifies for the Top N local leaderboard.
 */
export function qualifiesForLeaderboard(
  score: number,
  entries: LeaderboardEntry[],
  limit = 10
): boolean {
  if (score <= 0) return false;
  if (entries.length < limit) return true;
  const sorted = sortAndTrimLeaderboard(entries, limit);
  const lowest = sorted[sorted.length - 1];
  return !lowest || score > lowest.score;
}

export function shouldSpawnBoss(stage: number): boolean {
  return isBossStageNumber(stage);
}
