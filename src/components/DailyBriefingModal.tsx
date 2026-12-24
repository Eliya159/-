import React, { useEffect } from 'react';
import { Calendar, Flame, Play, Trophy, X } from 'lucide-react';
import type { DailyChallengeRecord, DailyStreakState } from '../game/types';
import { buildRankedDailyLadder, getActiveStreakCount } from '../game/daily';

interface DailyBriefingModalProps {
  record: DailyChallengeRecord;
  streak: DailyStreakState;
  onStartDaily: () => void;
  onOpenDailyBoard: () => void;
  onClose: () => void;
}

export const DailyBriefingModal: React.FC<DailyBriefingModalProps> = ({
  record,
  streak,
  onStartDaily,
  onOpenDailyBoard,
  onClose,
}) => {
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

  const activeStreak = getActiveStreakCount(streak, record.dateKey);
  const topRival = record.rivals[0];
  const ranked = buildRankedDailyLadder(
    record.rivals,
    record.personalBest,
    record.personalBestStage,
    record.personalBestBosses
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#04070f]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-briefing-title"
    >
      <div className="panel-surface w-full max-w-lg rounded-xl p-6 text-slate-100">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-amber-400" aria-hidden="true" />
              <h2
                id="daily-briefing-title"
                className="text-xl font-bold tracking-[0.14em] uppercase text-slate-50"
              >
                Daily Challenge
              </h2>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono tracking-[0.1em] text-slate-400 mt-1 tabular-nums">
              <span>{record.dateKey}</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300">×{record.totalBonusMult.toFixed(2)} Score Mult</span>
              {activeStreak > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                    <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                    {activeStreak}d Streak
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close daily challenge"
            onClick={onClose}
            className="w-8 h-8 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Fixed Daily Modifiers */}
        <div className="mb-5">
          <div className="text-[10px] font-mono tracking-[0.18em] text-slate-400 uppercase mb-2.5">
            Today&apos;s 3 Fixed Modifiers
          </div>
          <div className="grid gap-2">
            {record.modifiers.map((mod) => (
              <div
                key={mod.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#050914] border border-slate-700/60"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold tracking-[0.04em]" style={{ color: mod.color }}>
                    {mod.name}
                  </div>
                  <div className="text-xs text-slate-300">{mod.effect}</div>
                </div>
                <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums shrink-0">
                  +{Math.round(mod.scoreBonus * 100)}%
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Personal Best vs Rival #1 comparison */}
        <div className="grid grid-cols-3 gap-3 py-3.5 border-y border-slate-700/60 mb-5 text-center">
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
              Your Best
            </div>
            <div className="text-lg font-bold text-cyan-300 tabular-nums mt-0.5">
              {record.personalBest > 0 ? record.personalBest.toLocaleString() : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
              Rival #1
            </div>
            <div className="text-lg font-bold text-amber-400 tabular-nums mt-0.5">
              {topRival ? topRival.score.toLocaleString() : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
              Daily Rank
            </div>
            <div className="text-lg font-bold text-slate-100 tabular-nums mt-0.5">
              {ranked.rank ? `#${ranked.rank}` : '—'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-daily-start="true"
            onClick={onStartDaily}
            className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 text-slate-950 font-bold text-sm tracking-[0.14em] uppercase hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-slate-950" aria-hidden="true" />
            Start Daily Run
          </button>

          <button
            type="button"
            onClick={onOpenDailyBoard}
            className="min-h-[46px] px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800/90 border border-slate-600/60 text-slate-100 text-xs font-semibold tracking-[0.12em] uppercase hover:border-cyan-400/70 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trophy className="w-4 h-4 text-amber-400" aria-hidden="true" />
            Rivals
          </button>
        </div>
      </div>
    </div>
  );
};
