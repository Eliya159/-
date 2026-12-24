import React, { useEffect, useState } from 'react';
import { Flame, Home, Play, RotateCcw, Trophy } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { loadLastPlayerName } from '../game/leaderboard';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onOpenLeaderboard: (tab: 'alltime' | 'daily') => void;
  onSaveScore: (name: string) => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  hud,
  onResume,
  onRestart,
  onTitle,
  onOpenLeaderboard,
  onSaveScore,
}) => {
  const [playerName, setPlayerName] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (hud.phase === 'gameover') {
      setPlayerName(loadLastPlayerName());
      setNameError('');
    }
  }, [hud.phase]);

  if (hud.phase !== 'paused' && hud.phase !== 'gameover') {
    return null;
  }

  const isPaused = hud.phase === 'paused';
  const isDaily = hud.mode === 'daily';

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = playerName.trim();
    if (!cleaned) {
      setNameError('Enter a name (up to 12 characters).');
      return;
    }
    setNameError('');
    onSaveScore(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#04070f]/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="panel-surface w-full max-w-md rounded-xl p-6 sm:p-7 text-slate-100">
        <div className="text-center mb-5">
          <h2
            id="status-modal-title"
            className={`text-2xl sm:text-3xl font-bold tracking-[0.16em] uppercase ${
              isPaused ? 'text-cyan-300' : 'text-rose-400'
            }`}
          >
            {isPaused ? 'Paused' : isDaily ? 'Daily Complete' : 'Game Over'}
          </h2>
          <p className="text-xs font-mono tracking-[0.14em] text-slate-400 mt-1">
            {isDaily && hud.dailyDateKey ? `${hud.dailyDateKey} · ` : ''}
            {isPaused
              ? `STAGE ${hud.stage} · ${hud.stageName}`
              : `REACHED STAGE ${hud.stage} · ${hud.stageName}`}
          </p>
        </div>

        {/* Stat Row */}
        <div className="grid grid-cols-3 gap-3 py-4 border-y border-slate-700/60 mb-5 text-center">
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
              Score
            </div>
            <div className="text-xl font-bold text-slate-50 tabular-nums mt-0.5">
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
              {isDaily ? 'Daily Rank' : 'Best'}
            </div>
            <div className="text-xl font-bold text-cyan-300 tabular-nums mt-0.5">
              {isDaily && hud.dailyRank
                ? `#${hud.dailyRank}`
                : hud.bestScore.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-slate-400 uppercase">
              Bosses
            </div>
            <div className="text-xl font-bold text-amber-400 tabular-nums mt-0.5">
              {hud.bossesDefeated}
            </div>
          </div>
        </div>

        {/* Daily Streak & Rival Delta Comparison */}
        {!isPaused && isDaily && (
          <div className="mb-5 px-3.5 py-2.5 rounded-lg bg-[#050914] border border-slate-700/60 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              {hud.dailyStreak}d Streak
            </span>
            <span className="text-slate-300">
              {hud.dailyRank === 1
                ? 'Rank #1 Today!'
                : hud.dailyNextRivalGap !== null
                  ? `${hud.dailyNextRivalGap.toLocaleString()} pts to next rival`
                  : `Best: ${hud.dailyBestScore.toLocaleString()}`}
            </span>
          </div>
        )}

        {/* Qualifying All-Time Leaderboard Save Form */}
        {!isPaused && hud.qualifiesForBoard && !hud.scoreSaved && (
          <form onSubmit={handleSave} className="mb-5">
            <label
              htmlFor="arcade-name"
              className="block text-xs font-mono tracking-[0.14em] text-amber-300 uppercase mb-2"
            >
              New Top-10 Score · Save Your Name
            </label>
            <div className="flex gap-2">
              <input
                id="arcade-name"
                type="text"
                maxLength={12}
                value={playerName}
                onChange={(e) => {
                  setPlayerName(e.target.value);
                  if (nameError) setNameError('');
                }}
                placeholder="PLAYER"
                className="flex-1 min-h-[42px] px-3 rounded-lg bg-[#050914] border border-slate-600/70 text-slate-100 font-mono text-sm uppercase tracking-[0.1em] placeholder:text-slate-600"
              />
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs tracking-[0.12em] uppercase hover:bg-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                Save
              </button>
            </div>
            {nameError && <p className="text-xs text-rose-400 mt-1.5">{nameError}</p>}
          </form>
        )}

        {!isPaused && hud.scoreSaved && (
          <p className="text-center text-xs font-mono tracking-[0.12em] text-cyan-300 mb-5">
            Score saved to local leaderboard.
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-400 text-slate-950 font-bold text-sm tracking-[0.14em] uppercase hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-slate-950" aria-hidden="true" />
              Resume
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-400 text-slate-950 font-bold text-sm tracking-[0.14em] uppercase hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              {isDaily ? 'Retry Daily' : 'Play Again'}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={
                isPaused
                  ? onRestart
                  : () => onOpenLeaderboard(isDaily ? 'daily' : 'alltime')
              }
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800/90 border border-slate-600/60 text-slate-100 text-xs font-semibold tracking-[0.12em] uppercase hover:border-cyan-400/70 transition-colors cursor-pointer"
            >
              {isPaused ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Restart
                </>
              ) : (
                <>
                  <Trophy className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  {isDaily ? 'Daily Board' : 'Scores'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onTitle}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800/90 border border-slate-600/60 text-slate-100 text-xs font-semibold tracking-[0.12em] uppercase hover:border-slate-400 transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
