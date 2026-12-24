import React from 'react';
import { Flame, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { BOSS_PHASE_COLORS, POWERUP_META, type HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onPauseToggle: () => void;
  onMuteToggle: () => void;
  onRestart: () => void;
}

const LifeSocket: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <polygon
      points="12,2.5 21,12 12,21.5 3,12"
      fill={filled ? '#f43f8e' : 'rgba(15,23,42,0.75)'}
      stroke={filled ? '#ffe4e6' : 'rgba(148,163,184,0.35)'}
      strokeWidth={filled ? 1.8 : 1.4}
    />
    {filled && <polygon points="12,6.5 16.5,12 12,17.5 7.5,12" fill="#fda4af" opacity="0.65" />}
  </svg>
);

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onPauseToggle,
  onMuteToggle,
  onRestart,
}) => {
  const comboMult = Math.min(8, 1 + Math.floor((Math.max(0, hud.combo - 1)) / 3));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter Bar */}
      <div className="flex items-start justify-between gap-3 w-full max-w-[1100px] mx-auto">
        {/* Top-Left: Score, Best, Combo / Fever */}
        <div className="flex items-baseline gap-4 sm:gap-5 px-1">
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-mono tracking-[0.18em] text-cyan-300/80 uppercase">
              {hud.mode === 'daily' ? `Daily ×${hud.dailyBonusMult.toFixed(2)}` : 'Score'}
            </span>
            <span
              data-testid="hud-score"
              className={`text-2xl sm:text-3xl font-bold tabular-nums arcade-stroke arcade-text-shadow ${
                hud.feverActive ? 'text-amber-300' : 'text-slate-50'
              }`}
            >
              {hud.score.toLocaleString()}
            </span>
          </div>

          <div className="hidden sm:flex flex-col leading-none">
            <span className="text-[10px] font-mono tracking-[0.18em] text-slate-400 uppercase">
              Best
            </span>
            <span className="text-lg font-semibold text-slate-200 tabular-nums arcade-stroke">
              {hud.bestScore.toLocaleString()}
            </span>
          </div>

          {(hud.combo >= 3 || hud.feverActive) && (
            <div className="flex flex-col leading-none">
              <span
                className={`text-[10px] font-mono tracking-[0.16em] uppercase inline-flex items-center gap-1 ${
                  hud.feverActive ? 'text-amber-300 font-bold' : 'text-slate-300'
                }`}
              >
                {hud.feverActive && <Flame className="w-3 h-3" aria-hidden="true" />}
                {hud.feverActive ? 'Fever' : 'Combo'}
              </span>
              <span
                className={`text-lg sm:text-xl font-bold tabular-nums arcade-stroke ${
                  hud.feverActive ? 'text-amber-400' : 'text-cyan-300'
                }`}
              >
                ×{comboMult}
                {hud.feverActive ? '·1.5' : ''}
              </span>
            </div>
          )}
        </div>

        {/* Top-Center: Stage indicator OR 3-Bar Multi-Phase Boss Vitality Meter */}
        <div className="flex-1 flex flex-col items-center max-w-md px-2">
          {hud.isBossStage && hud.bossName ? (
            <div className="w-full max-w-[360px]" data-testid="boss-hud">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-mono tracking-[0.14em] mb-1">
                <span className="text-slate-100 font-semibold truncate">{hud.bossName}</span>
                <span
                  className="tabular-nums shrink-0 ml-2 font-semibold"
                  style={{ color: BOSS_PHASE_COLORS[hud.bossPhase].color }}
                >
                  PHASE {hud.bossPhase}/3 · {hud.bossBarHp[hud.bossPhase - 1]}/{hud.bossBarMaxHp[hud.bossPhase - 1]}
                </span>
              </div>

              {/* 3 Distinct Segmented Boss Health Bars */}
              <div className="grid grid-cols-3 gap-1.5">
                {([1, 2, 3] as const).map((barPhase) => {
                  const idx = barPhase - 1;
                  const maxVal = Math.max(1, hud.bossBarMaxHp[idx]);
                  const curVal = Math.max(0, hud.bossBarHp[idx]);
                  const pct = (curVal / maxVal) * 100;
                  const isActive = hud.bossPhase === barPhase;
                  const ghostPct = isActive
                    ? Math.max(pct, Math.min(100, (hud.bossDisplayBarHp / maxVal) * 100))
                    : pct;
                  const meta = BOSS_PHASE_COLORS[barPhase];

                  return (
                    <div
                      key={barPhase}
                      className={`relative h-3 w-full bg-[#0b1224]/95 rounded-sm overflow-hidden border ${
                        isActive ? 'border-slate-100/80' : 'border-slate-700/80'
                      }`}
                    >
                      {isActive && (
                        <div
                          className="absolute inset-y-0 left-0 bg-white/60"
                          style={{ width: `${ghostPct}%` }}
                        />
                      )}
                      <div
                        className="absolute inset-y-0 left-0"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: meta.bar,
                          opacity: isActive || curVal > 0 ? 1 : 0.25,
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-center gap-2 text-[10px] font-mono tracking-[0.16em] text-slate-300/90 mt-0.5">
                <span>{BOSS_PHASE_COLORS[hud.bossPhase].label}</span>
                <span aria-hidden="true">·</span>
                <span>{hud.bossPatternLabel}</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center leading-none">
              <span className="text-[10px] font-mono tracking-[0.2em] text-slate-400 uppercase">
                {hud.mode === 'daily' ? `Daily · Stage ${hud.stage}` : `Stage ${hud.stage}`}
              </span>
              <span
                data-testid="hud-stage"
                className="text-sm sm:text-base font-semibold tracking-[0.12em] text-cyan-200 arcade-stroke mt-0.5 whitespace-nowrap"
              >
                {hud.stageName}
              </span>
            </div>
          )}
        </div>

        {/* Top-Right: Lives sockets + utility buttons */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            className="flex items-center gap-1"
            aria-label={`Lives: ${hud.lives} of ${hud.maxLives}`}
            data-testid="hud-lives"
          >
            {Array.from({ length: hud.maxLives }, (_, i) => (
              <LifeSocket key={i} filled={i < hud.lives} />
            ))}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              onClick={(e) => {
                e.currentTarget.blur();
                onMuteToggle();
              }}
              className="w-9 h-9 rounded-md bg-[#0b1224]/90 border border-slate-600/50 text-slate-200 hover:border-cyan-400 hover:text-cyan-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.phase === 'paused' ? 'Resume game (P)' : 'Pause game (P)'}
              onClick={(e) => {
                e.currentTarget.blur();
                onPauseToggle();
              }}
              className="w-9 h-9 rounded-md bg-[#0b1224]/90 border border-slate-600/50 text-slate-200 hover:border-cyan-400 hover:text-cyan-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              {hud.phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart game (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 rounded-md bg-[#0b1224]/90 border border-slate-600/50 text-slate-200 hover:border-amber-400 hover:text-amber-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Transient Stage / Boss Phase Banner */}
      {hud.stageBanner && hud.phase === 'playing' && (
        <div className="self-center mt-24 px-5 py-1.5 text-sm sm:text-lg font-bold tracking-[0.22em] text-slate-50 uppercase arcade-stroke arcade-text-shadow pointer-events-none">
          {hud.stageBanner}
        </div>
      )}

      {/* Bottom Perimeter: Active Timed Buffs, Daily modifiers summary & Launch/Dash hint */}
      <div className="flex items-end justify-between gap-4 w-full max-w-[1100px] mx-auto min-h-[24px]">
        <div className="flex flex-wrap items-center gap-3">
          {hud.activeBuffs.map((buff) => {
            const meta = POWERUP_META[buff.type];
            const pct = Math.max(0, Math.min(100, (buff.remaining / buff.duration) * 100));
            return (
              <div key={buff.type} className="flex flex-col gap-0.5 min-w-[82px]">
                <div className="flex items-center justify-between text-[10px] font-mono tracking-[0.12em]">
                  <span style={{ color: meta.color }} className="font-semibold">
                    {meta.short}
                  </span>
                  <span className="text-slate-300 tabular-nums">{buff.remaining.toFixed(1)}s</span>
                </div>
                <div className="h-1.5 w-full bg-slate-900/90 rounded-sm overflow-hidden">
                  <div
                    className="h-full"
                    style={{ width: `${pct}%`, backgroundColor: meta.color }}
                  />
                </div>
              </div>
            );
          })}

          {hud.activeBuffs.length === 0 && hud.mode === 'daily' && hud.dailyModifiers.length > 0 && (
            <div className="text-[10px] font-mono tracking-[0.08em] text-slate-400 arcade-stroke">
              {hud.dailyModifiers.map((m) => m.name).join(' · ')}
            </div>
          )}
        </div>

        <div className="text-[11px] font-mono tracking-[0.12em] text-slate-300/90 arcade-stroke whitespace-nowrap">
          {hud.ballOnPaddle && hud.phase === 'playing' && (
            <span className="text-cyan-300">PRESS SPACE / CLICK TO LAUNCH</span>
          )}
          {!hud.ballOnPaddle && hud.laserReady && hud.phase === 'playing' && (
            <span className="text-rose-300">HOLD SPACE / CLICK TO FIRE</span>
          )}
          {!hud.ballOnPaddle && !hud.laserReady && hud.phase === 'playing' && (
            <span className={hud.dashReadyPct >= 1 ? 'text-cyan-300/85' : 'text-slate-500'}>
              {hud.dashReadyPct >= 1 ? 'DASH READY (SHIFT)' : 'DASH RECHARGING'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
