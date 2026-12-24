export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'arcade' | 'daily';

export type BrickKind = 'normal' | 'armored' | 'explosive' | 'carrier' | 'bumper';

export type PowerUpType = 'multi' | 'laser' | 'wide' | 'shield' | 'slow' | 'life';

export type DailyModifierId =
  | 'turbo'
  | 'heavy_armor'
  | 'rapid_laser'
  | 'glass_cannon'
  | 'prism_surge'
  | 'twin_shield'
  | 'slim_paddle'
  | 'overclock'
  | 'extra_drops';

export type DailyModifierSlot = 'pace' | 'hazard' | 'arsenal';

export interface DailyModifier {
  id: DailyModifierId;
  slot: DailyModifierSlot;
  name: string;
  effect: string;
  scoreBonus: number; // e.g. 0.15 = +15%
  color: string;
}

export interface DailyRival {
  id: string;
  name: string;
  score: number;
  stage: number;
  bossesDefeated: number;
  isPlayer?: boolean;
}

export interface DailyStreakState {
  currentStreak: number;
  bestStreak: number;
  lastPlayedDate: string | null;
}

export interface DailyChallengeRecord {
  dateKey: string;
  seed: number;
  modifiers: [DailyModifier, DailyModifier, DailyModifier];
  totalBonusMult: number;
  rivals: DailyRival[];
  personalBest: number;
  personalBestStage: number;
  personalBestBosses: number;
  attempts: number;
  completedToday: boolean;
}

export interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: BrickKind;
  hp: number;
  maxHp: number;
  color: string;
  accent: string;
  hitFlash: number;
  shakeOffset: number;
  powerUp?: PowerUpType;
  alive: boolean;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  speed: number;
  stuckToPaddle: boolean;
  stuckOffsetX: number;
  trailX: Float32Array;
  trailY: Float32Array;
  trailHead: number;
  trailCount: number;
  fireFlash: number;
}

export interface Paddle {
  x: number; // center X
  y: number; // top Y
  w: number;
  baseW: number;
  h: number;
  vx: number;
  squashX: number;
  squashY: number;
  hitFlash: number;
  laserCooldown: number;
  recoilY: number;
  shieldFlash: number;
  dashTimer: number;
  dashCooldown: number;
  dashDir: number;
  dashInvuln: number;
}

export interface PowerUpCapsule {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  type: PowerUpType;
  spin: number;
  alive: boolean;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  fromPlayer: boolean;
  damage: number;
  color: string;
  alive: boolean;
}

export interface BeamAttack {
  x: number; // center X
  width: number;
  timer: number;
  windup: number;
  duration: number;
  active: boolean;
}

export type BossPattern = 'volley' | 'summon' | 'beam';

export interface BossShield {
  angle: number;
  radius: number;
  width: number;
  height: number;
}

export interface BossEntity {
  name: string;
  tier: number;
  x: number; // center X
  y: number; // center Y
  w: number;
  h: number;
  /** 1-indexed active bar: 1 (Shield), 2 (Overdrive), 3 (Core) */
  phase: 1 | 2 | 3;
  /** Remaining HP in each of the 3 health bars */
  barHp: [number, number, number];
  /** Max HP for each of the 3 health bars */
  barMaxHp: [number, number, number];
  /** Delayed trailing ghost HP for active bar */
  displayBarHp: number;
  /** Total remaining HP across all 3 bars */
  hp: number;
  maxHp: number;
  /** Dramatic brief freeze/transition when shattering a bar */
  phaseBreakTimer: number;
  baseY: number;
  moveDir: number;
  moveSpeed: number;
  hitFlash: number;
  pattern: BossPattern;
  patternTimer: number;
  attackCooldown: number;
  windupTimer: number;
  volleyTargetX: number;
  shields: BossShield[];
  beam: BeamAttack | null;
  invulnIntro: number;
  defeating: boolean;
  defeatTimer: number;
  color: string;
  accent: string;
}

export interface ActiveBuff {
  type: 'laser' | 'wide' | 'shield' | 'slow';
  remaining: number;
  duration: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  stage: number;
  bossesDefeated: number;
  date: string;
  isCurrent?: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  dailyDateKey: string | null;
  dailyModifiers: DailyModifier[];
  dailyBonusMult: number;
  dailyStreak: number;
  dailyBestScore: number;
  dailyRank: number | null;
  dailyTotalEntries: number;
  dailyNextRivalGap: number | null;
  score: number;
  bestScore: number;
  stage: number;
  stageName: string;
  lives: number;
  maxLives: number;
  combo: number;
  feverActive: boolean;
  feverHeat: number; // 0..1 progress to Fever or remaining heat
  dashReadyPct: number; // 0..1
  bricksRemaining: number;
  bossesDefeated: number;
  isBossStage: boolean;
  bossName: string | null;
  bossPhase: 1 | 2 | 3;
  bossBarHp: [number, number, number];
  bossBarMaxHp: [number, number, number];
  bossDisplayBarHp: number;
  bossHp: number;
  bossMaxHp: number;
  bossPatternLabel: string;
  muted: boolean;
  activeBuffs: ActiveBuff[];
  ballOnPaddle: boolean;
  laserReady: boolean;
  stageBanner: string | null;
  runTimeSec: number;
  qualifiesForBoard: boolean;
  scoreSaved: boolean;
  lastSavedId: string | null;
}

export const WORLD_W = 960;
export const WORLD_H = 720;
export const WALL_PAD = 24;
export const PLAY_LEFT = WALL_PAD;
export const PLAY_RIGHT = WORLD_W - WALL_PAD;
export const PLAY_TOP = 64;
export const PLAY_BOTTOM = WORLD_H;

export const PADDLE_BASE_W = 128;
export const PADDLE_WIDE_MULT = 1.48;
export const PADDLE_SLIM_MULT = 0.78;
export const PADDLE_H = 16;
export const PADDLE_Y = WORLD_H - 52;
export const PADDLE_MAX_SPEED = 760;

export const DASH_DURATION = 0.16;
export const DASH_INVULN = 0.28;
export const DASH_COOLDOWN = 1.6;
export const DASH_SPEED = 1480;

export const FEVER_COMBO_THRESHOLD = 12;

export const BALL_RADIUS = 8;
export const BALL_BASE_SPEED = 460;
export const BALL_MAX_SPEED = 790;
export const BALL_TRAIL_LEN = 16;
export const MAX_BALLS = 12;

export const MAX_LIVES = 5;
export const STARTING_LIVES = 3;

export const BUFF_DURATIONS = {
  laser: 12,
  wide: 14,
  shield: 16,
  slow: 10,
} as const;

export const POWERUP_META: Record<
  PowerUpType,
  { label: string; short: string; color: string; bg: string }
> = {
  multi: { label: 'Multi-Ball', short: 'x3', color: '#22d3ee', bg: 'rgba(34,211,238,0.18)' },
  laser: { label: 'Laser', short: 'LASER', color: '#f43f8e', bg: 'rgba(244,63,142,0.18)' },
  wide: { label: 'Wide Paddle', short: 'WIDE', color: '#a3e635', bg: 'rgba(163,230,53,0.18)' },
  shield: { label: 'Shield', short: 'SHLD', color: '#fbbf24', bg: 'rgba(251,191,36,0.18)' },
  slow: { label: 'Slow Mo', short: 'SLOW', color: '#a78bfa', bg: 'rgba(167,139,250,0.18)' },
  life: { label: '+1 Life', short: '+1UP', color: '#fb7185', bg: 'rgba(251,113,133,0.2)' },
};

export const BOSS_ROSTER = [
  { name: 'CHRONO AEGIS', color: '#f43f8e', accent: '#22d3ee' },
  { name: 'NOVA WARDEN', color: '#fb923c', accent: '#fbbf24' },
  { name: 'OMEGA PRISM', color: '#a78bfa', accent: '#f43f8e' },
  { name: 'VECTOR TITAN', color: '#22d3ee', accent: '#a3e635' },
] as const;

export const BOSS_PHASE_COLORS: Record<1 | 2 | 3, { label: string; color: string; bar: string }> = {
  1: { label: 'SHIELD', color: '#fbbf24', bar: '#fbbf24' },
  2: { label: 'OVERDRIVE', color: '#f43f8e', bar: '#f43f8e' },
  3: { label: 'CORE', color: '#22d3ee', bar: '#22d3ee' },
};

export function isBossStageNumber(stage: number): boolean {
  return stage > 0 && stage % 5 === 0;
}
