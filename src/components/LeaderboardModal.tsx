import React, { useEffect, useState } from 'react';
import { Calendar, Flame, Trophy, X } from 'lucide-react';
import type { DailyChallengeRecord, DailyStreakState, LeaderboardEntry } from '../game/types';
import { buildRankedDailyLadder, getActiveStreakCount } from '../game/daily';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  dailyRecord: DailyChallengeRecord;
  dailyStreak: DailyStreakState;
  initialTab?: 'alltime' | 'daily';
  highlightId?: string | null;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  entries,
  dailyRecord,
  dailyStreak,
  initialTab = 'alltime',
  highlightId,
  onClose,
}) => {
  const [tab, setTab] = useState<'alltime' | 'daily'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeStreak = getActiveStreakCount(dailyStreak, dailyRecord.dateKey);
  const dailyLadder = buildRankedDailyLadder(
    dailyRecord.rivals,
    dailyRecord.personalBest,
    dailyRecord.personalBestStage,
    dailyRecord.personalBestBosses
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#04070f]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="panel-surface w-full max-w-md rounded-xl p-6 text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            {tab === 'daily' ? (
              <Calendar className="w-5 h-5 text-amber-400" aria-hidden="true" />
            ) : (
              <Trophy className="w-5 h-5 text-amber-400" aria-hidden="true" />
            )}
            <h2
              id="leaderboard-title"
              className="text-xl font-bold tracking-[0.14em] uppercase text-slate-50"
            >
              {tab === 'daily' ? 'Daily Rivals' : 'High Scores'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close high scores"
            onClick={onClose}
            className="w-8 h-8 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tab Switch */}
        <div className="flex items-center gap-1 p-1 bg-[#050914] border border-slate-700/60 rounded-lg mb-4">
          <button
            type="button"
            onClick={() => setTab('alltime')}
            className={`flex-1 py-1.5 text-xs font-semibold tracking-[0.1em] uppercase rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'alltime'
                ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            All-Time Local
          </button>
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`flex-1 py-1.5 text-xs font-semibold tracking-[0.1em] uppercase rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'daily'
                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Today&apos;s Daily
          </button>
        </div>

        {tab === 'daily' && (
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-3 tabular-nums">
            <span>{dailyRecord.dateKey} · Seeded Rivals</span>
            {activeStreak > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                <Flame className="w-3 h-3" aria-hidden="true" />
                {activeStreak}d Streak
              </span>
            )}
          </div>
        )}

        <div className="border-b border-slate-700/60 pb-2 mb-1 grid grid-cols-[44px_1fr_92px_68px] text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
          <span>Rank</span>
          <span>Player</span>
          <span className="text-right">Score</span>
          <span className="text-right">Stage</span>
        </div>

        {tab === 'alltime' ? (
          entries.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-8">No scores recorded yet.</p>
          ) : (
            <ol className="divide-y divide-slate-800/80 max-h-[340px] overflow-y-auto">
              {entries.map((entry, idx) => {
                const isCurrent = Boolean(highlightId && entry.id === highlightId);
                return (
                  <li
                    key={entry.id}
                    className={`grid grid-cols-[44px_1fr_92px_68px] items-center py-2.5 text-sm font-mono tabular-nums ${
                      isCurrent ? 'text-cyan-300 font-semibold' : 'text-slate-200'
                    }`}
                  >
                    <span
                      className={
                        idx === 0
                          ? 'text-amber-400 font-bold'
                          : idx === 1
                            ? 'text-slate-300 font-semibold'
                            : idx === 2
                              ? 'text-orange-400 font-semibold'
                              : 'text-slate-500'
                      }
                    >
                      #{idx + 1}
                    </span>
                    <span className="truncate pr-2">{entry.name}</span>
                    <span className="text-right font-semibold">{entry.score.toLocaleString()}</span>
                    <span className="text-right text-slate-400">
                      S{entry.stage}
                      {entry.bossesDefeated > 0 ? ` · ${entry.bossesDefeated}B` : ''}
                    </span>
                  </li>
                );
              })}
            </ol>
          )
        ) : (
          <ol className="divide-y divide-slate-800/80 max-h-[340px] overflow-y-auto">
            {dailyLadder.entries.map((entry, idx) => (
              <li
                key={entry.id}
                className={`grid grid-cols-[44px_1fr_92px_68px] items-center py-2.5 text-sm font-mono tabular-nums ${
                  entry.isPlayer ? 'text-cyan-300 font-bold' : 'text-slate-200'
                }`}
              >
                <span
                  className={
                    idx === 0
                      ? 'text-amber-400 font-bold'
                      : idx === 1
                        ? 'text-slate-300 font-semibold'
                        : idx === 2
                          ? 'text-orange-400 font-semibold'
                          : 'text-slate-500'
                  }
                >
                  #{idx + 1}
                </span>
                <span className="truncate pr-2">
                  {entry.name}
                  {entry.isPlayer ? ' (YOU)' : ''}
                </span>
                <span className="text-right font-semibold">{entry.score.toLocaleString()}</span>
                <span className="text-right text-slate-400">
                  S{entry.stage}
                  {entry.bossesDefeated > 0 ? ` · ${entry.bossesDefeated}B` : ''}
                </span>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-6 py-2 rounded-lg bg-slate-800 text-slate-100 border border-slate-600/60 text-xs font-semibold tracking-[0.14em] uppercase hover:border-cyan-400 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
