import type { LeaderboardEntry } from './types';
import { qualifiesForLeaderboard, sortAndTrimLeaderboard } from './physics';

const STORAGE_KEY = 'prism_break_leaderboard_v1';
const LAST_NAME_KEY = 'prism_break_last_player_v1';
const MAX_ENTRIES = 10;

const SEED_ENTRIES: LeaderboardEntry[] = [
  { id: 'seed-1', name: 'KIRA', score: 48200, stage: 12, bossesDefeated: 2, date: '2026-12-01' },
  { id: 'seed-2', name: 'NOVA', score: 36450, stage: 10, bossesDefeated: 1, date: '2026-12-03' },
  { id: 'seed-3', name: 'ZED', score: 27900, stage: 8, bossesDefeated: 1, date: '2026-12-05' },
  { id: 'seed-4', name: 'VEX', score: 19300, stage: 6, bossesDefeated: 1, date: '2026-12-07' },
  { id: 'seed-5', name: 'LUX', score: 14800, stage: 5, bossesDefeated: 0, date: '2026-12-09' },
  { id: 'seed-6', name: 'ORIN', score: 9400, stage: 4, bossesDefeated: 0, date: '2026-12-11' },
  { id: 'seed-7', name: 'TESS', score: 6250, stage: 3, bossesDefeated: 0, date: '2026-12-13' },
  { id: 'seed-8', name: 'JYN', score: 3800, stage: 2, bossesDefeated: 0, date: '2026-12-15' },
];

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_ENTRIES));
      return SEED_ENTRIES;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return SEED_ENTRIES;
    }
    const valid = parsed.filter(
      (e): e is LeaderboardEntry =>
        e &&
        typeof e.id === 'string' &&
        typeof e.name === 'string' &&
        typeof e.score === 'number' &&
        typeof e.stage === 'number'
    );
    return valid.length > 0 ? sortAndTrimLeaderboard(valid, MAX_ENTRIES) : SEED_ENTRIES;
  } catch {
    return SEED_ENTRIES;
  }
}

export function getBestScore(entries?: LeaderboardEntry[]): number {
  const list = entries ?? loadLeaderboard();
  return list.length > 0 ? list[0].score : 0;
}

export function canSaveScore(score: number): boolean {
  return qualifiesForLeaderboard(score, loadLeaderboard(), MAX_ENTRIES);
}

export function saveLeaderboardScore(
  name: string,
  score: number,
  stage: number,
  bossesDefeated: number
): { entries: LeaderboardEntry[]; savedId: string } {
  const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, 12).toUpperCase() || 'ACE';
  const current = loadLeaderboard();
  const savedId = `run-${Date.now()}`;
  const entry: LeaderboardEntry = {
    id: savedId,
    name: cleanName,
    score: Math.round(score),
    stage,
    bossesDefeated,
    date: new Date().toISOString().slice(0, 10),
  };

  const next = sortAndTrimLeaderboard([...current, entry], MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem(LAST_NAME_KEY, cleanName);
  } catch {
    // ignore quota/private-mode errors
  }
  return { entries: next, savedId };
}

export function loadLastPlayerName(): string {
  try {
    return localStorage.getItem(LAST_NAME_KEY) || '';
  } catch {
    return '';
  }
}
