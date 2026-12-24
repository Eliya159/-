import React from 'react';
import { Calendar, Flame, Play, Trophy } from 'lucide-react';

interface TitleOverlayProps {
  bestScore: number;
  dailyStreak: number;
  onStart: () => void;
  onOpenDaily: () => void;
  onOpenLeaderboard: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  bestScore,
  dailyStreak,
  onStart,
  onOpenDaily,
  onOpenLeaderboard,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 pt-5 pb-3 pointer-events-none">
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 68% 54% at 50% 42%, rgba(4,7,15,0.72) 0%, rgba(4,7,15,0.38) 65%, rgba(4,7,15,0.68) 100%)',
        }}
      />

      {/* Quiet top line showing Best Score & Daily Streak */}
      <div className="relative h-6 flex items-center justify-center gap-3 text-xs font-mono tracking-[0.18em] text-slate-300/85 tabular-nums">
        {bestScore > 0 && <span>BEST {bestScore.toLocaleString()}</span>}
        {dailyStreak > 0 && (
          <>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              {dailyStreak}D STREAK
            </span>
          </>
        )}
      </div>

      {/* Center Lockup & 3 Menu Actions */}
      <div className="relative flex flex-col items-center gap-7 max-w-2xl w-full text-center pointer-events-auto">
        <div className="w-full flex flex-col items-center">
          <svg
            viewBox="0 0 640 160"
            className="w-full max-w-[540px] h-auto drop-shadow-[0_14px_32px_rgba(0,0,0,0.85)]"
            role="img"
            aria-label="PRISM BREAK"
          >
            <defs>
              <linearGradient
                id="pbCyanFrame"
                gradientUnits="userSpaceOnUse"
                x1="104"
                y1="0"
                x2="536"
                y2="0"
              >
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.15" />
                <stop offset="28%" stopColor="#22d3ee" stopOpacity="1" />
                <stop offset="72%" stopColor="#f43f8e" stopOpacity="1" />
                <stop offset="100%" stopColor="#f43f8e" stopOpacity="0.15" />
              </linearGradient>
              <linearGradient id="pbPrismCore" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#e0f2fe" />
                <stop offset="48%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#f43f8e" />
              </linearGradient>
            </defs>

            <g transform="translate(320, 26)">
              <polygon
                points="0,-20 22,0 0,20 -22,0"
                fill="#0b1224"
                stroke="#22d3ee"
                strokeWidth="2.5"
              />
              <polygon points="0,-13 13,0 0,13 -13,0" fill="url(#pbPrismCore)" opacity="0.92" />
              <line x1="-118" y1="0" x2="-34" y2="0" stroke="#22d3ee" strokeWidth="2" opacity="0.7" />
              <line x1="34" y1="0" x2="118" y2="0" stroke="#f43f8e" strokeWidth="2" opacity="0.7" />
              <polygon points="-46,-5 -34,0 -46,5" fill="#22d3ee" />
              <polygon points="46,-5 34,0 46,5" fill="#f43f8e" />
            </g>

            <text
              x="320"
              y="108"
              textAnchor="middle"
              fill="#f8fafc"
              stroke="#060913"
              strokeWidth="8"
              paintOrder="stroke fill"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="74"
              letterSpacing="10"
            >
              PRISM BREAK
            </text>

            <path
              d="M 104 128 L 536 128"
              stroke="url(#pbCyanFrame)"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <polygon points="320,121 329,128 320,135 311,128" fill="#fbbf24" />
          </svg>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-8 py-3 rounded-lg bg-cyan-400 text-slate-950 font-bold text-base tracking-[0.14em] uppercase hover:bg-cyan-300 active:scale-[0.98] transition-all duration-150 cursor-pointer shadow-[0_0_28px_rgba(34,211,238,0.42)] whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-slate-950" aria-hidden="true" />
            Play
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenDaily();
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-lg bg-[#0b1224]/92 text-amber-200 border border-amber-400/50 font-semibold text-sm tracking-[0.12em] uppercase hover:border-amber-300 hover:text-amber-100 active:scale-[0.98] transition-all duration-150 cursor-pointer whitespace-nowrap"
          >
            <Calendar className="w-4 h-4 text-amber-400" aria-hidden="true" />
            Daily Challenge
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenLeaderboard();
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-lg bg-[#0b1224]/92 text-slate-100 border border-slate-500/45 font-semibold text-sm tracking-[0.12em] uppercase hover:border-cyan-400/70 hover:text-cyan-200 active:scale-[0.98] transition-all duration-150 cursor-pointer whitespace-nowrap"
          >
            <Trophy className="w-4 h-4 text-amber-400" aria-hidden="true" />
            High Scores
          </button>
        </div>
      </div>

      {/* Single flat borderless control-hint line */}
      <p className="relative text-xs sm:text-[13px] font-mono tracking-[0.05em] text-slate-300/85 text-center arcade-text-shadow">
        Mouse / A-D / ← → Move · Space / Click Launch &amp; Laser · Shift / R-Click Dash · P Pause · M Mute
      </p>
    </div>
  );
};
