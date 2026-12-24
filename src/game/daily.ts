import type {
  DailyChallengeRecord,
  DailyModifier,
  DailyRival,
  DailyStreakState,
} from './types';

const DAILY_HISTORY_KEY = 'prism_break_daily_history_v1';
const DAILY_STREAK_KEY = 'prism_break_daily_streak_v1';

export const DAILY_MODIFIER_POOL: DailyModifier[] = [
  // Pace / Physics slot
  {
    id: 'turbo',
    slot: 'pace',
    name: 'Turbo Velocity',
    effect: '+18% ball speed',
    scoreBonus: 0.15,
    color: '#22d3ee',
  },
  {
    id: 'overclock',
    slot: 'pace',
    name: 'Overclocked Combo',
    effect: 'Fever triggers at 8 combo',
    scoreBonus: 0.1,
    color: '#fbbf24',
  },
  {
    id: 'slim_paddle',
    slot: 'pace',
    name: 'Precision Paddle',
    effect: '22% narrower paddle',
    scoreBonus: 0.2,
    color: '#fb923c',
  },
  // Hazard / Brick slot
  {
    id: 'heavy_armor',
    slot: 'hazard',
    name: 'Reinforced Grid',
    effect: 'More armored multi-hit bricks',
    scoreBonus: 0.15,
    color: '#cbd5e1',
  },
  {
    id: 'prism_surge',
    slot: 'hazard',
    name: 'Prism Surge',
    effect: 'Double explosive chain bricks',
    scoreBonus: 0.1,
    color: '#fb923c',
  },
  {
    id: 'glass_cannon',
    slot: 'hazard',
    name: 'Glass Cannon',
    effect: 'Start with 2 lives, +35% score',
    scoreBonus: 0.35,
    color: '#f43f8e',
  },
  // Arsenal / Support slot
  {
    id: 'rapid_laser',
    slot: 'arsenal',
    name: 'Rapid Laser',
    effect: 'Starts with 10s twin lasers',
    scoreBonus: 0.05,
    color: '#f43f8e',
  },
  {
    id: 'twin_shield',
    slot: 'arsenal',
    name: 'Aegis Start',
    effect: 'Starts with bottom shield',
    scoreBonus: 0.05,
    color: '#a3e635',
  },
  {
    id: 'extra_drops',
    slot: 'arsenal',
    name: 'Supply Drop',
    effect: 'Higher power-up drop rate',
    scoreBonus: 0.05,
    color: '#a78bfa',
  },
];

const RIVAL_NAMES = [
  'VEX-9',
  'SOLAR',
  'KIRA',
  'NEXUS',
  'LYRA',
  'ZERO',
  'ORION',
  'BYTE',
  'PULSE',
  'ECHO',
  'RUNE',
  'AXEL',
  'MIRA',
  'VOLT',
  'SORA',
  'FLUX',
];

export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getPrevUtcDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  return getUtcDateKey(dt);
}

export function hashDateToSeed(dateKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic Mulberry32 PRNG keyed by a 32-bit unsigned integer seed.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically picks exactly 3 non-conflicting modifiers:
 * one pace/physics, one hazard/brick, and one arsenal/support modifier.
 */
export function pickDailyModifiers(seed: number): [DailyModifier, DailyModifier, DailyModifier] {
  const rng = createSeededRng(seed ^ 0xa53c9e11);
  const bySlot = (slot: DailyModifier['slot']) =>
    DAILY_MODIFIER_POOL.filter((m) => m.slot === slot);

  const pace = bySlot('pace');
  const hazard = bySlot('hazard');
  const arsenal = bySlot('arsenal');

  return [
    pace[Math.floor(rng() * pace.length)],
    hazard[Math.floor(rng() * hazard.length)],
    arsenal[Math.floor(rng() * arsenal.length)],
  ];
}

export function computeModifierScoreMult(modifiers: DailyModifier[]): number {
  const bonus = modifiers.reduce((sum, m) => sum + m.scoreBonus, 0);
  return Number((1 + bonus).toFixed(2));
}

/**
 * Generate 10 deterministic global rival entries spread from accessible to master scores.
 */
export function generateDailyRivals(seed: number): DailyRival[] {
  const rng = createSeededRng(seed ^ 0x51f2d9b7);
  const shuffledNames = [...RIVAL_NAMES];
  for (let i = shuffledNames.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledNames[i], shuffledNames[j]] = [shuffledNames[j], shuffledNames[i]];
  }

  const tiers = [
    { base: 42000, span: 18000, stage: 10, bosses: 2 },
    { base: 31500, span: 9000, stage: 8, bosses: 1 },
    { base: 24000, span: 6500, stage: 7, bosses: 1 },
    { base: 18500, span: 5000, stage: 6, bosses: 1 },
    { base: 14000, span: 3800, stage: 5, bosses: 0 },
    { base: 10500, span: 2800, stage: 4, bosses: 0 },
    { base: 7600, span: 2200, stage: 3, bosses: 0 },
    { base: 5100, span: 1800, stage: 3, bosses: 0 },
    { base: 3200, span: 1400, stage: 2, bosses: 0 },
    { base: 1600, span: 1000, stage: 1, bosses: 0 },
  ];

  return tiers
    .map((t, idx) => ({
      id: `rival-${idx + 1}`,
      name: shuffledNames[idx],
      score: Math.round((t.base + rng() * t.span) / 50) * 50,
      stage: t.stage + (rng() > 0.6 ? 1 : 0),
      bossesDefeated: t.bosses,
    }))
    .sort((a, b) => b.score - a.score);
}

export function buildRankedDailyLadder(
  rivals: DailyRival[],
  playerScore: number,
  playerStage: number,
  playerBosses: number,
  playerName = 'YOU'
): { entries: DailyRival[]; rank: number | null; nextRivalGap: number | null } {
  if (playerScore <= 0) {
    return { entries: [...rivals], rank: null, nextRivalGap: null };
  }
  const merged: DailyRival[] = [
    ...rivals,
    {
      id: 'player-daily',
      name: playerName.toUpperCase().slice(0, 12) || 'YOU',
      score: Math.round(playerScore),
      stage: playerStage,
      bossesDefeated: playerBosses,
      isPlayer: true,
    },
  ].sort((a, b) => b.score - a.score);

  const idx = merged.findIndex((e) => e.isPlayer);
  const rank = idx >= 0 ? idx + 1 : null;
  const nextAbove = idx > 0 ? merged[idx - 1] : null;
  const nextRivalGap = nextAbove ? Math.max(0, nextAbove.score - Math.round(playerScore)) : 0;

  return { entries: merged, rank, nextRivalGap };
}

/**
 * Advance streak state when a daily run is completed/recorded on dateKey.
 */
export function computeUpdatedStreak(
  current: DailyStreakState,
  dateKey: string
): DailyStreakState {
  if (current.lastPlayedDate === dateKey) {
    return current;
  }
  const prevDay = getPrevUtcDateKey(dateKey);
  const nextStreak = current.lastPlayedDate === prevDay ? current.currentStreak + 1 : 1;
  return {
    currentStreak: nextStreak,
    bestStreak: Math.max(current.bestStreak, nextStreak),
    lastPlayedDate: dateKey,
  };
}

/**
 * Returns the active streak count (0 if player missed yesterday).
 */
export function getActiveStreakCount(
  streak: DailyStreakState,
  todayKey = getUtcDateKey()
): number {
  if (!streak.lastPlayedDate) return 0;
  if (streak.lastPlayedDate === todayKey) return streak.currentStreak;
  if (streak.lastPlayedDate === getPrevUtcDateKey(todayKey)) return streak.currentStreak;
  return 0;
}

// ---- localStorage wrappers ----

interface StoredDailyHistory {
  [dateKey: string]: {
    personalBest: number;
    personalBestStage: number;
    personalBestBosses: number;
    attempts: number;
  };
}

function readDailyHistory(): StoredDailyHistory {
  try {
    const raw = localStorage.getItem(DAILY_HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredDailyHistory) : {};
  } catch {
    return {};
  }
}

export function loadDailyStreak(): DailyStreakState {
  try {
    const raw = localStorage.getItem(DAILY_STREAK_KEY);
    if (!raw) {
      return { currentStreak: 0, bestStreak: 0, lastPlayedDate: null };
    }
    const parsed = JSON.parse(raw) as Partial<DailyStreakState>;
    return {
      currentStreak: typeof parsed.currentStreak === 'number' ? parsed.currentStreak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      lastPlayedDate: typeof parsed.lastPlayedDate === 'string' ? parsed.lastPlayedDate : null,
    };
  } catch {
    return { currentStreak: 0, bestStreak: 0, lastPlayedDate: null };
  }
}

export function getTodayDailyChallenge(dateKey = getUtcDateKey()): DailyChallengeRecord {
  const seed = hashDateToSeed(dateKey);
  const modifiers = pickDailyModifiers(seed);
  const totalBonusMult = computeModifierScoreMult(modifiers);
  const rivals = generateDailyRivals(seed);
  const history = readDailyHistory()[dateKey];

  return {
    dateKey,
    seed,
    modifiers,
    totalBonusMult,
    rivals,
    personalBest: history?.personalBest ?? 0,
    personalBestStage: history?.personalBestStage ?? 0,
    personalBestBosses: history?.personalBestBosses ?? 0,
    attempts: history?.attempts ?? 0,
    completedToday: Boolean(history && history.attempts > 0),
  };
}

export function recordDailyRun(
  dateKey: string,
  score: number,
  stage: number,
  bossesDefeated: number
): { record: DailyChallengeRecord; streak: DailyStreakState; isNewBest: boolean } {
  const roundedScore = Math.round(score);
  const history = readDailyHistory();
  const prev = history[dateKey] ?? {
    personalBest: 0,
    personalBestStage: 0,
    personalBestBosses: 0,
    attempts: 0,
  };

  const isNewBest = roundedScore > prev.personalBest;
  history[dateKey] = {
    personalBest: isNewBest ? roundedScore : prev.personalBest,
    personalBestStage: isNewBest ? stage : Math.max(prev.personalBestStage, stage),
    personalBestBosses: isNewBest ? bossesDefeated : Math.max(prev.personalBestBosses, bossesDefeated),
    attempts: prev.attempts + 1,
  };

  const nextStreak = computeUpdatedStreak(loadDailyStreak(), dateKey);

  try {
    localStorage.setItem(DAILY_HISTORY_KEY, JSON.stringify(history));
    localStorage.setItem(DAILY_STREAK_KEY, JSON.stringify(nextStreak));
  } catch {
    // ignore storage errors
  }

  return {
    record: getTodayDailyChallenge(dateKey),
    streak: nextStreak,
    isNewBest,
  };
}
