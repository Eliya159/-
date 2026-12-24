import type { BossEntity, Brick, BrickKind, DailyModifierId, PowerUpType } from './types';
import {
  BOSS_PHASE_COLORS,
  BOSS_ROSTER,
  PLAY_LEFT,
  PLAY_RIGHT,
  PLAY_TOP,
  WORLD_W,
  isBossStageNumber,
} from './types';
import { getBossBarMaxHps, pickPowerUp } from './physics';

const COLS = 11;
const GAP = 7;
const AREA_W = PLAY_RIGHT - PLAY_LEFT - 44; // 868px
const BRICK_W = Math.floor((AREA_W - GAP * (COLS - 1)) / COLS); // ~72px
const BRICK_H = 26;
const GRID_LEFT = Math.floor(PLAY_LEFT + (PLAY_RIGHT - PLAY_LEFT - (BRICK_W * COLS + GAP * (COLS - 1))) / 2);
const GRID_TOP = PLAY_TOP + 42;

const PALETTE = [
  { color: '#22d3ee', accent: '#cffafe' }, // cyan
  { color: '#f43f8e', accent: '#ffe4e6' }, // magenta
  { color: '#fbbf24', accent: '#fef3c7' }, // amber
  { color: '#a3e635', accent: '#ecfccb' }, // lime
  { color: '#a78bfa', accent: '#ede9fe' }, // violet
  { color: '#fb923c', accent: '#ffedd5' }, // orange
];

const STAGE_NAMES = [
  'NEON ENTRY',
  'PRISM ARCH',
  'VOLT DIAMOND',
  'CYBER CHEVRON',
  'CHRONO AEGIS',
  'GLASS FORTRESS',
  'SPLIT CORRIDOR',
  'HEX CASCADE',
  'SHARD MATRIX',
  'NOVA WARDEN',
];

export function getStageName(stage: number): string {
  if (stage <= STAGE_NAMES.length) {
    return STAGE_NAMES[stage - 1] ?? `SECTOR ${stage}`;
  }
  if (isBossStageNumber(stage)) {
    const idx = Math.floor(stage / 5 - 1) % BOSS_ROSTER.length;
    return `${BOSS_ROSTER[idx].name} ${Math.ceil(stage / 20) > 1 ? `MK-${Math.ceil(stage / 20)}` : 'II'}`;
  }
  return `SECTOR ${stage}`;
}

function makeBrick(
  id: number,
  col: number,
  row: number,
  kind: BrickKind,
  hp: number,
  colorIdx: number,
  powerUp?: PowerUpType
): Brick {
  const pal = PALETTE[Math.abs(colorIdx) % PALETTE.length];
  let color = pal.color;
  let accent = pal.accent;

  if (kind === 'explosive') {
    color = '#fb923c';
    accent = '#fef08a';
  } else if (kind === 'bumper') {
    color = '#475569';
    accent = '#cbd5e1';
  } else if (kind === 'armored' && hp >= 3) {
    color = '#e2e8f0';
    accent = '#22d3ee';
  }

  return {
    id,
    x: GRID_LEFT + col * (BRICK_W + GAP),
    y: GRID_TOP + row * (BRICK_H + GAP),
    w: BRICK_W,
    h: BRICK_H,
    kind,
    hp,
    maxHp: hp,
    color,
    accent,
    hitFlash: 0,
    shakeOffset: 0,
    powerUp,
    alive: true,
  };
}

/**
 * Deterministic-feeling pseudo-random helper seeded by stage & cell so each
 * sector has a recognizable, replayable silhouette.
 */
function cellHash(stage: number, col: number, row: number): number {
  const x = Math.sin(stage * 97.31 + col * 19.7 + row * 43.13) * 43758.5453;
  return x - Math.floor(x);
}

export interface StageBuildOptions {
  dailySeed?: number;
  modifiers?: DailyModifierId[];
}

export function buildStageBricks(stage: number, options?: StageBuildOptions): Brick[] {
  const bricks: Brick[] = [];
  let nextId = 1;
  const modSet = new Set<DailyModifierId>(options?.modifiers ?? []);
  const seedShift = options?.dailySeed ? (options.dailySeed % 997) : 0;

  if (isBossStageNumber(stage)) {
    // Minimal flank escort bricks on boss stages so players can trigger power-ups.
    const escortRows = [4, 5];
    const escortCols = [0, 1, COLS - 2, COLS - 1];
    for (const r of escortRows) {
      for (const c of escortCols) {
        const isCarrier = r === 4 && (c === 1 || c === COLS - 2);
        const kind: BrickKind = isCarrier ? 'carrier' : 'normal';
        const pwr: PowerUpType | undefined = isCarrier
          ? c === 1
            ? 'multi'
            : 'laser'
          : undefined;
        bricks.push(makeBrick(nextId++, c, r + 1, kind, 1, r + c, pwr));
      }
    }
    return bricks;
  }

  const patternIdx = options?.dailySeed
    ? Math.abs(options.dailySeed + stage - 1) % 8
    : (stage - 1) % 8;
  const loopTier = Math.floor((stage - 1) / 10);
  const extraHp = Math.min(2, loopTier);
  const heavyArmor = modSet.has('heavy_armor');
  const prismSurge = modSet.has('prism_surge');

  const pushCell = (c: number, r: number, kind: BrickKind = 'normal', hp = 1, colorIdx = r) => {
    const h = cellHash(stage + seedShift, c, r);
    let finalKind = kind;
    let finalHp = hp;
    let powerUp: PowerUpType | undefined;

    if (prismSurge && finalKind === 'normal' && h > 0.78) {
      finalKind = 'explosive';
    }

    if (finalKind === 'normal' || finalKind === 'armored') {
      const armorRoll = heavyArmor ? 0.56 : 0.86;
      finalHp = Math.min(3, hp + (h > armorRoll && (stage >= 2 || heavyArmor) ? 1 : 0) + extraHp);
      if (finalHp >= 2 && finalKind === 'normal') finalKind = 'armored';
    }

    const dropChance = modSet.has('extra_drops') ? 0.3 : 0.2;
    if (finalKind !== 'bumper' && finalKind !== 'explosive' && h < dropChance) {
      finalKind = 'carrier';
      powerUp = pickPowerUp(cellHash(stage + seedShift + 3, c, r));
    }

    bricks.push(makeBrick(nextId++, c, r, finalKind, finalHp, colorIdx, powerUp));
  };

  if (patternIdx === 0) {
    // Stage 1: Crisp inviting wall with explosive prism pair & guaranteed Multi + Laser carriers
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < COLS; c++) {
        if (r === 2 && (c === 3 || c === 7)) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else if (r === 4 && c === 5) {
          bricks.push(makeBrick(nextId++, c, r, 'carrier', 1, 0, 'multi'));
        } else if (r === 3 && (c === 2 || c === 8)) {
          bricks.push(makeBrick(nextId++, c, r, 'carrier', 1, 1, 'laser'));
        } else if (r === 0 && c % 2 === 1) {
          bricks.push(makeBrick(nextId++, c, r, 'armored', 2 + extraHp, 4));
        } else {
          bricks.push(makeBrick(nextId++, c, r, 'normal', 1 + extraHp, r));
        }
      }
    }
  } else if (patternIdx === 1) {
    // Prism Arch
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < COLS; c++) {
        const dist = Math.abs(c - 5);
        if (r === 5 && dist <= 2) continue;
        if (r === 4 && dist <= 1) continue;
        if (r === 0 && dist === 0) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else if (r === 3 && (c === 1 || c === 9)) {
          bricks.push(makeBrick(nextId++, c, r, 'bumper', 99, 0));
        } else if (r === 2 && dist === 3) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else {
          pushCell(c, r, dist >= 4 ? 'armored' : 'normal', dist >= 4 ? 2 : 1, dist + r);
        }
      }
    }
  } else if (patternIdx === 2) {
    // Volt Diamond
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < COLS; c++) {
        const md = Math.abs(c - 5) + Math.abs(r - 3);
        if (md > 5) continue;
        if (md === 0) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else if (md === 1) {
          pushCell(c, r, 'armored', 2, 1);
        } else if (md === 3 && (c === 2 || c === 8)) {
          bricks.push(makeBrick(nextId++, c, r, 'carrier', 1, 0, c === 2 ? 'multi' : 'laser'));
        } else {
          pushCell(c, r, 'normal', 1, md);
        }
      }
    }
  } else if (patternIdx === 3) {
    // Cyber Chevron
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < COLS; c++) {
        const dist = Math.abs(c - 5);
        if ((r + dist) % 2 === 1 && r > 0 && r < 5) continue;
        if (r === 5 && (c === 0 || c === COLS - 1)) {
          bricks.push(makeBrick(nextId++, c, r, 'bumper', 99, 0));
        } else if (r === 2 && (c === 5 || c === 1 || c === 9)) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else {
          pushCell(c, r, r <= 1 ? 'armored' : 'normal', r <= 1 ? 2 : 1, c);
        }
      }
    }
  } else if (patternIdx === 4) {
    // Glass Fortress
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c === 5 && r >= 2 && r <= 4) continue;
        if ((c === 2 || c === 8) && r === 5) {
          bricks.push(makeBrick(nextId++, c, r, 'bumper', 99, 0));
        } else if (r === 1 && (c === 3 || c === 7)) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else if (r === 0 || c === 0 || c === COLS - 1) {
          pushCell(c, r, 'armored', 2, 4);
        } else {
          pushCell(c, r, 'normal', 1, r + 2);
        }
      }
    }
  } else if (patternIdx === 5) {
    // Split Corridor
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c === 3 || c === 7) {
          if (r === 3) bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
          continue;
        }
        if (r === 6 && c === 5) {
          bricks.push(makeBrick(nextId++, c, r, 'bumper', 99, 0));
        } else {
          pushCell(c, r, r % 3 === 0 ? 'armored' : 'normal', r % 3 === 0 ? 2 : 1, c < 3 ? 0 : c < 7 ? 1 : 3);
        }
      }
    }
  } else if (patternIdx === 6) {
    // Hex Cascade
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < COLS; c++) {
        if (r % 2 === 1 && (c === 0 || c === COLS - 1)) continue;
        if ((r + c) % 4 === 0 && r > 0 && r < 6) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else {
          pushCell(c, r, r < 2 ? 'armored' : 'normal', r < 2 ? 2 : 1, r + Math.floor(c / 2));
        }
      }
    }
  } else {
    // Shard Matrix
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < COLS; c++) {
        const edge = r === 0 || r === 6 || c === 0 || c === COLS - 1;
        if (!edge && (c + r) % 2 === 0 && r >= 2 && r <= 4) {
          if (c === 5) bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
          continue;
        }
        if (edge && (c === 5 || (r === 3 && (c === 0 || c === COLS - 1)))) {
          bricks.push(makeBrick(nextId++, c, r, 'explosive', 1, 5));
        } else {
          pushCell(c, r, edge ? 'armored' : 'normal', edge ? 2 : 1, c + r);
        }
      }
    }
  }

  return bricks;
}

export function spawnBossSummonBricks(existing: Brick[], startId: number): Brick[] {
  const spawned: Brick[] = [];
  const candidateCols = [2, 3, 7, 8];
  const row = 5;
  let id = startId;

  for (const c of candidateCols) {
    const x = GRID_LEFT + c * (BRICK_W + GAP);
    const y = GRID_TOP + row * (BRICK_H + GAP);
    const occupied = existing.some((b) => b.alive && Math.abs(b.x - x) < 20 && Math.abs(b.y - y) < 20);
    if (!occupied) {
      const isPower = c === 3 || c === 7;
      spawned.push(
        makeBrick(
          id++,
          c,
          row,
          isPower ? 'carrier' : 'armored',
          isPower ? 1 : 2,
          isPower ? 0 : 4,
          isPower ? (c === 3 ? 'laser' : 'multi') : undefined
        )
      );
    }
  }
  return spawned;
}

export function createBossForStage(stage: number): BossEntity {
  const tier = Math.max(1, Math.floor(stage / 5));
  const spec = BOSS_ROSTER[(tier - 1) % BOSS_ROSTER.length];
  const barMaxHp = getBossBarMaxHps(stage);
  const totalHp = barMaxHp[0] + barMaxHp[1] + barMaxHp[2];
  const shieldCount = Math.min(4, 2 + Math.floor((tier - 1) / 1));

  return {
    name: tier > 1 ? `${spec.name} ${tier}` : spec.name,
    tier,
    x: WORLD_W / 2,
    y: PLAY_TOP - 80,
    w: 162,
    h: 60,
    phase: 1,
    barHp: [barMaxHp[0], barMaxHp[1], barMaxHp[2]],
    barMaxHp: [barMaxHp[0], barMaxHp[1], barMaxHp[2]],
    displayBarHp: barMaxHp[0],
    hp: totalHp,
    maxHp: totalHp,
    phaseBreakTimer: 0,
    baseY: PLAY_TOP + 106,
    moveDir: 1,
    moveSpeed: Math.min(240, 140 + (tier - 1) * 20),
    hitFlash: 0,
    pattern: 'volley',
    patternTimer: 0,
    attackCooldown: 1.5,
    windupTimer: 0,
    volleyTargetX: WORLD_W / 2,
    shields: Array.from({ length: shieldCount }, (_, idx) => ({
      angle: (idx * Math.PI * 2) / shieldCount,
      radius: 112,
      width: 44,
      height: 14,
    })),
    beam: null,
    invulnIntro: 1.15,
    defeating: false,
    defeatTimer: 0,
    color: BOSS_PHASE_COLORS[1].color,
    accent: spec.accent,
  };
}
