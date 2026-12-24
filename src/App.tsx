import React, { useEffect, useRef, useState } from 'react';
import { PrismBreakEngine } from './game/engine';
import { getBestScore, loadLeaderboard, saveLeaderboardScore } from './game/leaderboard';
import {
  getActiveStreakCount,
  getTodayDailyChallenge,
  loadDailyStreak,
} from './game/daily';
import type {
  DailyChallengeRecord,
  DailyStreakState,
  HudSnapshot,
  LeaderboardEntry,
} from './game/types';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { DailyBriefingModal } from './components/DailyBriefingModal';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'arcade',
  dailyDateKey: null,
  dailyModifiers: [],
  dailyBonusMult: 1,
  dailyStreak: 0,
  dailyBestScore: 0,
  dailyRank: null,
  dailyTotalEntries: 0,
  dailyNextRivalGap: null,
  score: 0,
  bestScore: 0,
  stage: 1,
  stageName: 'NEON ENTRY',
  lives: 3,
  maxLives: 5,
  combo: 0,
  feverActive: false,
  feverHeat: 0,
  dashReadyPct: 1,
  bricksRemaining: 0,
  bossesDefeated: 0,
  isBossStage: false,
  bossName: null,
  bossPhase: 1,
  bossBarHp: [0, 0, 0],
  bossBarMaxHp: [1, 1, 1],
  bossDisplayBarHp: 0,
  bossHp: 0,
  bossMaxHp: 1,
  bossPatternLabel: '',
  muted: false,
  activeBuffs: [],
  ballOnPaddle: true,
  laserReady: false,
  stageBanner: null,
  runTimeSec: 0,
  qualifiesForBoard: false,
  scoreSaved: false,
  lastSavedId: null,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PrismBreakEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    bestScore: getBestScore(),
    dailyStreak: getActiveStreakCount(loadDailyStreak()),
  }));
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState<'alltime' | 'daily'>('alltime');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [dailyOpen, setDailyOpen] = useState(false);
  const [dailyRecord, setDailyRecord] = useState<DailyChallengeRecord>(() => getTodayDailyChallenge());
  const [dailyStreak, setDailyStreak] = useState<DailyStreakState>(() => loadDailyStreak());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new PrismBreakEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      if (params.get('mode') === 'daily') {
        engine.startDailyChallenge(false);
      } else {
        const stageParam = Number(params.get('stage'));
        const startStage = Number.isInteger(stageParam) && stageParam >= 1 ? stageParam : 1;
        engine.startNewGame(startStage, false);
      }
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const refreshDaily = () => {
    setDailyRecord(getTodayDailyChallenge());
    setDailyStreak(loadDailyStreak());
  };

  const handleStart = () => {
    setLeaderboardOpen(false);
    setDailyOpen(false);
    engineRef.current?.startNewGame(1);
    canvasRef.current?.focus();
  };

  const handleStartDaily = () => {
    setLeaderboardOpen(false);
    setDailyOpen(false);
    engineRef.current?.startDailyChallenge(true);
    canvasRef.current?.focus();
  };

  const handleRestartCurrentMode = () => {
    if (hud.mode === 'daily') {
      handleStartDaily();
    } else {
      handleStart();
    }
  };

  const handlePauseToggle = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (hud.phase === 'paused') {
      engine.resume();
    } else if (hud.phase === 'playing') {
      engine.pause();
    }
  };

  const handleOpenDaily = () => {
    refreshDaily();
    setLeaderboardOpen(false);
    setDailyOpen(true);
  };

  const handleOpenLeaderboard = (tab: 'alltime' | 'daily' = 'alltime') => {
    setLeaderboard(loadLeaderboard());
    refreshDaily();
    setLeaderboardTab(tab);
    setDailyOpen(false);
    setLeaderboardOpen(true);
  };

  const handleSaveScore = (name: string) => {
    const { entries, savedId } = saveLeaderboardScore(
      name,
      hud.score,
      hud.stage,
      hud.bossesDefeated
    );
    setLeaderboard(entries);
    const best = entries.length > 0 ? entries[0].score : hud.score;
    engineRef.current?.markScoreSaved(savedId, best);
  };

  const activeStreak = getActiveStreakCount(dailyStreak, dailyRecord.dateKey);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#04070f]">
      <div className="fixed inset-0">
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          tabIndex={0}
          aria-label="Prism Break game canvas"
          className="block w-full h-full outline-none cursor-crosshair"
        />
      </div>

      {hud.phase === 'title' && !leaderboardOpen && !dailyOpen && (
        <TitleOverlay
          bestScore={hud.bestScore}
          dailyStreak={activeStreak}
          onStart={handleStart}
          onOpenDaily={handleOpenDaily}
          onOpenLeaderboard={() => handleOpenLeaderboard('alltime')}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <GameHud
          hud={hud}
          onPauseToggle={handlePauseToggle}
          onMuteToggle={() => engineRef.current?.toggleMute()}
          onRestart={handleRestartCurrentMode}
        />
      )}

      {!leaderboardOpen && !dailyOpen && (
        <StatusModal
          hud={hud}
          onResume={() => engineRef.current?.resume()}
          onRestart={handleRestartCurrentMode}
          onTitle={() => {
            refreshDaily();
            engineRef.current?.returnToTitle();
          }}
          onOpenLeaderboard={(tab) => handleOpenLeaderboard(tab)}
          onSaveScore={handleSaveScore}
        />
      )}

      {dailyOpen && (
        <DailyBriefingModal
          record={dailyRecord}
          streak={dailyStreak}
          onStartDaily={handleStartDaily}
          onOpenDailyBoard={() => handleOpenLeaderboard('daily')}
          onClose={() => setDailyOpen(false)}
        />
      )}

      {leaderboardOpen && (
        <LeaderboardModal
          entries={leaderboard}
          dailyRecord={dailyRecord}
          dailyStreak={dailyStreak}
          initialTab={leaderboardTab}
          highlightId={hud.lastSavedId}
          onClose={() => setLeaderboardOpen(false)}
        />
      )}
    </main>
  );
}
