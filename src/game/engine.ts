import {
  BALL_MAX_SPEED,
  BALL_RADIUS,
  BALL_TRAIL_LEN,
  BOSS_PHASE_COLORS,
  BUFF_DURATIONS,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_INVULN,
  DASH_SPEED,
  FEVER_COMBO_THRESHOLD,
  MAX_BALLS,
  MAX_LIVES,
  PADDLE_BASE_W,
  PADDLE_H,
  PADDLE_MAX_SPEED,
  PADDLE_SLIM_MULT,
  PADDLE_WIDE_MULT,
  PADDLE_Y,
  PLAY_BOTTOM,
  PLAY_LEFT,
  PLAY_RIGHT,
  PLAY_TOP,
  POWERUP_META,
  STARTING_LIVES,
  WORLD_H,
  WORLD_W,
  isBossStageNumber,
  type ActiveBuff,
  type Ball,
  type BossEntity,
  type Brick,
  type DailyChallengeRecord,
  type DailyModifierId,
  type GameMode,
  type GamePhase,
  type HudSnapshot,
  type Paddle,
  type PowerUpCapsule,
  type PowerUpType,
  type Projectile,
} from './types';
import {
  applyBossPhaseDamage,
  clampPaddleX,
  collectExplosionTargets,
  computeBrickScore,
  computePaddleBounce,
  countBreakableBricks,
  createMultiBallVectors,
  enforceMinVerticalSpeed,
  getStageBallSpeed,
  intersectCircleRect,
  pickPowerUp,
  reflectVelocity,
} from './physics';
import {
  buildStageBricks,
  createBossForStage,
  getStageName,
  spawnBossSummonBricks,
} from './levels';
import {
  buildRankedDailyLadder,
  getActiveStreakCount,
  getTodayDailyChallenge,
  loadDailyStreak,
  recordDailyRun,
} from './daily';
import { arcadeAudio } from './audio';
import { canSaveScore, getBestScore } from './leaderboard';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  glowSize: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  spark: boolean;
}

interface DashGhost {
  active: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  active: boolean;
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

const PARTICLE_POOL_SIZE = 480;
const GHOST_POOL_SIZE = 16;
const RING_POOL_SIZE = 24;
const POPUP_POOL_SIZE = 48;

export class PrismBreakEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudChange: (snapshot: HudSnapshot) => void;

  // Pre-baked radial glow sprite cache for ultra-fast additive particle blending
  private glowSprites = new Map<string, HTMLCanvasElement>();

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;

  // Viewport transform
  private viewW = WORLD_W;
  private viewH = WORLD_H;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private dpr = 1;
  private resizeObserver: ResizeObserver | null = null;

  // Game mode & daily state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'arcade';
  private dailyRecord: DailyChallengeRecord | null = null;
  private activeModSet = new Set<DailyModifierId>();
  private dailyRank: number | null = null;
  private dailyNextRivalGap: number | null = null;
  private dailyStreakCount = 0;

  // Core run state
  private score = 0;
  private bestScore = 0;
  private stage = 1;
  private lives = STARTING_LIVES;
  private combo = 0;
  private comboResetTimer = 0;
  private feverActive = false;
  private bossesDefeated = 0;
  private runTimeSec = 0;
  private stageClearDelay = 0;
  private defeatBeatTimer = 0;
  private stageBannerText: string | null = null;
  private stageBannerTimer = 0;
  private qualifiesForBoard = false;
  private scoreSaved = false;
  private lastSavedId: string | null = null;

  // Entities
  private paddle: Paddle;
  private balls: Ball[] = [];
  private bricks: Brick[] = [];
  private capsules: PowerUpCapsule[] = [];
  private projectiles: Projectile[] = [];
  private boss: BossEntity | null = null;
  private nextBrickId = 500;

  // Timed buffs
  private buffTimers: Record<'laser' | 'wide' | 'shield' | 'slow', number> = {
    laser: 0,
    wide: 0,
    shield: 0,
    slow: 0,
  };
  private shieldBouncePulse = 0;

  // Juice
  private hitstopTimer = 0;
  private trauma = 0;
  private wallFlashLeft = 0;
  private wallFlashRight = 0;
  private wallFlashTop = 0;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#22d3ee';
  private paddleInvuln = 0;

  // Zero-GC pools
  private particles: Particle[] = [];
  private particleCursor = 0;
  private ghosts: DashGhost[] = [];
  private ghostCursor = 0;
  private ghostSpawnAccum = 0;
  private rings: ShockRing[] = [];
  private ringCursor = 0;
  private popups: FloatingPopup[] = [];
  private popupCursor = 0;

  // Input
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerWorldX = WORLD_W / 2;
  private lastInputMode: 'pointer' | 'keyboard' = 'keyboard';
  private actionHeld = false;
  private actionJustPressed = false;
  private actionBuffer = 0;

  // Snapshot throttle
  private hudDirty = true;
  private lastHudEmit = 0;

  constructor(canvas: HTMLCanvasElement, onHudChange: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.onHudChange = onHudChange;
    this.bestScore = getBestScore();
    this.dailyStreakCount = getActiveStreakCount(loadDailyStreak());

    this.paddle = this.createPaddle();
    this.initPools();
    this.warmGlowSprites();
    this.loadStage(1, true);
    this.setupResize();
    this.bindEvents();
    this.syncBodyState();
    this.emitHud(true);
    this.startLoop();
  }

  private warmGlowSprites(): void {
    const colors = [
      '#22d3ee',
      '#f43f8e',
      '#fbbf24',
      '#a3e635',
      '#a78bfa',
      '#fb923c',
      '#fb7185',
      '#e2e8f0',
      '#cbd5e1',
      '#ffffff',
      '#fef08a',
      '#cffafe',
    ];
    for (const c of colors) {
      this.getGlowSprite(c);
    }
  }

  private getGlowSprite(color: string): HTMLCanvasElement {
    const cached = this.glowSprites.get(color);
    if (cached) return cached;

    const size = 64;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const gctx = off.getContext('2d');
    if (gctx) {
      const half = size / 2;
      const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, color);
      grad.addColorStop(0.55, this.hexToRgba(color, 0.35));
      grad.addColorStop(1, this.hexToRgba(color, 0));
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, size, size);
    }
    this.glowSprites.set(color, off);
    return off;
  }

  private hexToRgba(color: string, alpha: number): string {
    if (color.startsWith('#') && color.length === 7) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      return `rgba(${r},${g},${b},${alpha})`;
    }
    return `rgba(34,211,238,${alpha})`;
  }

  private initPools(): void {
    this.particles = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      glowSize: 18,
      life: 0,
      maxLife: 0.4,
      color: '#22d3ee',
      drag: 0.94,
      spark: false,
    }));

    this.ghosts = Array.from({ length: GHOST_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      w: PADDLE_BASE_W,
      h: PADDLE_H,
      life: 0,
      maxLife: 0.22,
    }));

    this.rings = Array.from({ length: RING_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      r: 8,
      maxR: 60,
      life: 0,
      maxLife: 0.35,
      color: '#22d3ee',
    }));

    this.popups = Array.from({ length: POPUP_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -55,
      text: '',
      color: '#fff',
      life: 0,
      maxLife: 0.7,
      scale: 1,
    }));
  }

  private createPaddle(baseW = PADDLE_BASE_W): Paddle {
    return {
      x: WORLD_W / 2,
      y: PADDLE_Y,
      w: baseW,
      baseW,
      h: PADDLE_H,
      vx: 0,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      laserCooldown: 0,
      recoilY: 0,
      shieldFlash: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDir: 1,
      dashInvuln: 0,
    };
  }

  private createBall(x: number, y: number, vx: number, vy: number, stuck = false): Ball {
    const speed = Math.hypot(vx, vy) || this.getCurrentBaseSpeed();
    const trailX = new Float32Array(BALL_TRAIL_LEN);
    const trailY = new Float32Array(BALL_TRAIL_LEN);
    trailX.fill(x);
    trailY.fill(y);
    return {
      x,
      y,
      vx,
      vy,
      r: BALL_RADIUS,
      speed,
      stuckToPaddle: stuck,
      stuckOffsetX: 0,
      trailX,
      trailY,
      trailHead: 0,
      trailCount: 0,
      fireFlash: 0,
    };
  }

  private getCurrentBaseSpeed(): number {
    const base = getStageBallSpeed(this.stage);
    return this.activeModSet.has('turbo') ? Math.min(BALL_MAX_SPEED - 40, base * 1.18) : base;
  }

  private getFeverThreshold(): number {
    return this.activeModSet.has('overclock') ? 8 : FEVER_COMBO_THRESHOLD;
  }

  private getScoreExtraMult(): number {
    return this.mode === 'daily' && this.dailyRecord ? this.dailyRecord.totalBonusMult : 1;
  }

  private spawnBallOnPaddle(autoLaunch = false): void {
    const speed = this.getCurrentBaseSpeed();
    const angle = Math.random() * 0.44 - 0.22;
    const vx = Math.sin(angle) * speed;
    const vy = -Math.cos(angle) * speed;
    this.balls = [
      this.createBall(this.paddle.x, this.paddle.y - BALL_RADIUS - 2, vx, vy, !autoLaunch),
    ];
  }

  private loadStage(stageNum: number, attractDemo = false): void {
    this.stage = stageNum;
    const buildOpts =
      this.mode === 'daily' && this.dailyRecord && !attractDemo
        ? {
            dailySeed: this.dailyRecord.seed,
            modifiers: this.dailyRecord.modifiers.map((m) => m.id),
          }
        : undefined;
    this.bricks = buildStageBricks(stageNum, buildOpts);
    this.nextBrickId = 500 + this.bricks.length;
    this.capsules = [];
    this.projectiles = [];
    this.stageClearDelay = 0;

    if (isBossStageNumber(stageNum)) {
      this.boss = createBossForStage(stageNum);
      this.stageBannerText = `WARNING · ${this.boss.name} · 3 PHASES`;
      this.stageBannerTimer = 2.6;
      this.screenFlashColor = this.boss.color;
      this.screenFlashAlpha = 0.28;
      if (!attractDemo) {
        arcadeAudio.playBossTelegraph();
      }
    } else {
      this.boss = null;
      this.stageBannerText = attractDemo ? null : `STAGE ${stageNum} · ${getStageName(stageNum)}`;
      this.stageBannerTimer = attractDemo ? 0 : 1.75;
    }

    this.paddle.x = WORLD_W / 2;
    this.paddle.vx = 0;
    this.paddle.dashTimer = 0;
    this.spawnBallOnPaddle(attractDemo);
    this.hudDirty = true;
  }

  // ---- Public API ----

  public startNewGame(startStage = 1, unlockAudio = true): void {
    if (unlockAudio) arcadeAudio.unlock();
    this.mode = 'arcade';
    this.dailyRecord = null;
    this.activeModSet.clear();
    this.resetAndStart(startStage, STARTING_LIVES, PADDLE_BASE_W);
  }

  public startDailyChallenge(unlockAudio = true): void {
    if (unlockAudio) arcadeAudio.unlock();
    this.mode = 'daily';
    this.dailyRecord = getTodayDailyChallenge();
    this.activeModSet = new Set(this.dailyRecord.modifiers.map((m) => m.id));
    this.dailyStreakCount = getActiveStreakCount(loadDailyStreak(), this.dailyRecord.dateKey);

    const startLives = this.activeModSet.has('glass_cannon') ? 2 : STARTING_LIVES;
    const baseW = this.activeModSet.has('slim_paddle')
      ? Math.round(PADDLE_BASE_W * PADDLE_SLIM_MULT)
      : PADDLE_BASE_W;

    this.resetAndStart(1, startLives, baseW);

    if (this.activeModSet.has('rapid_laser')) {
      this.buffTimers.laser = 10;
    }
    if (this.activeModSet.has('twin_shield')) {
      this.buffTimers.shield = 14;
      this.shieldBouncePulse = 0.7;
    }
    this.hudDirty = true;
  }

  private resetAndStart(startStage: number, lives: number, paddleBaseW: number): void {
    this.clearInputs();
    this.score = 0;
    this.lives = lives;
    this.combo = 0;
    this.comboResetTimer = 0;
    this.feverActive = false;
    this.bossesDefeated = 0;
    this.runTimeSec = 0;
    this.defeatBeatTimer = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.paddleInvuln = 0;
    this.dailyRank = null;
    this.dailyNextRivalGap = null;
    this.qualifiesForBoard = false;
    this.scoreSaved = false;
    this.lastSavedId = null;
    this.buffTimers = { laser: 0, wide: 0, shield: 0, slow: 0 };
    this.paddle = this.createPaddle(paddleBaseW);
    this.bestScore = getBestScore();
    this.phase = 'playing';
    this.loadStage(startStage, false);
    this.syncBodyState();
    this.emitHud(true);
  }

  public pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.clearInputs();
    this.syncBodyState();
    this.emitHud(true);
  }

  public resume(): void {
    if (this.phase !== 'paused') return;
    arcadeAudio.unlock();
    this.phase = 'playing';
    this.clearInputs();
    this.lastTime = performance.now();
    this.syncBodyState();
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.mode = 'arcade';
    this.dailyRecord = null;
    this.activeModSet.clear();
    this.clearInputs();
    this.buffTimers = { laser: 0, wide: 0, shield: 0, slow: 0 };
    this.feverActive = false;
    this.paddle = this.createPaddle();
    this.loadStage(1, true);
    this.bestScore = getBestScore();
    this.dailyStreakCount = getActiveStreakCount(loadDailyStreak());
    this.syncBodyState();
    this.emitHud(true);
  }

  public toggleMute(): boolean {
    const next = arcadeAudio.toggleMute();
    if (!next) arcadeAudio.unlock();
    this.hudDirty = true;
    this.emitHud(true);
    return next;
  }

  public markScoreSaved(savedId: string, newBest: number): void {
    this.scoreSaved = true;
    this.lastSavedId = savedId;
    this.bestScore = Math.max(this.bestScore, newBest);
    this.hudDirty = true;
    this.emitHud(true);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.unbindEvents();
  }

  // ---- Input & Resize ----

  private clearInputs(): void {
    this.keys.clear();
    this.pointerActive = false;
    this.actionHeld = false;
    this.actionJustPressed = false;
    this.actionBuffer = 0;
  }

  private syncBodyState(): void {
    document.body.dataset.state = this.phase;
    document.body.dataset.mode = this.mode;
    document.body.dataset.stage = String(this.stage);
    document.body.dataset.score = String(Math.round(this.score));
  }

  private setupResize(): void {
    const updateSize = () => {
      const parent = this.canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      this.viewW = Math.max(320, w);
      this.viewH = Math.max(320, h);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.round(this.viewW * this.dpr);
      this.canvas.height = Math.round(this.viewH * this.dpr);
      this.canvas.style.width = `${this.viewW}px`;
      this.canvas.style.height = `${this.viewH}px`;

      const scaleX = this.viewW / WORLD_W;
      const scaleY = this.viewH / WORLD_H;
      this.scale = Math.min(scaleX, scaleY);
      this.offsetX = (this.viewW - WORLD_W * this.scale) / 2;
      this.offsetY = (this.viewH - WORLD_H * this.scale) / 2;
    };

    updateSize();
    this.resizeObserver = new ResizeObserver(updateSize);
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private screenToWorldX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    return (localX - this.offsetX) / Math.max(0.01, this.scale);
  }

  private triggerDash(explicitDir?: number): void {
    if (this.phase !== 'playing') return;
    if (this.paddle.dashCooldown > 0 || this.paddle.dashTimer > 0) return;

    let dir = explicitDir ?? 0;
    if (dir === 0) {
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dir = -1;
      else if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dir = 1;
      else if (this.lastInputMode === 'pointer') {
        dir = this.pointerWorldX < this.paddle.x ? -1 : 1;
      } else {
        dir = this.paddle.vx < 0 ? -1 : 1;
      }
    }

    this.paddle.dashDir = dir;
    this.paddle.dashTimer = DASH_DURATION;
    this.paddle.dashInvuln = DASH_INVULN;
    this.paddle.dashCooldown = DASH_COOLDOWN;
    this.paddle.squashX = 1.24;
    this.paddle.squashY = 0.72;
    this.spawnAdditiveBurst(this.paddle.x, this.paddle.y + this.paddle.h / 2, '#22d3ee', 14, 240);
    this.addTrauma(0.14);
    arcadeAudio.playDash();
    this.hudDirty = true;
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    const isInput = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (isInput) return;

    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startNewGame();
      }
      return;
    }

    if (this.phase === 'paused') {
      if (code === 'Escape' || code === 'KeyP' || code === 'Space' || code === 'Enter') {
        this.resume();
      } else if (code === 'KeyR') {
        if (this.mode === 'daily') this.startDailyChallenge();
        else this.startNewGame();
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (code === 'Enter') {
        if (this.mode === 'daily') this.startDailyChallenge();
        else this.startNewGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      this.pause();
      return;
    }
    if (code === 'KeyR') {
      if (this.mode === 'daily') this.startDailyChallenge();
      else this.startNewGame();
      return;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      arcadeAudio.unlock();
      this.triggerDash();
      return;
    }

    this.keys.add(code);
    if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') {
      this.lastInputMode = 'keyboard';
    }
    if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
      arcadeAudio.unlock();
      this.actionHeld = true;
      this.actionJustPressed = true;
      this.actionBuffer = 0.14;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      this.actionHeld = false;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    this.pointerWorldX = this.screenToWorldX(e.clientX);
    this.pointerActive = true;
    this.lastInputMode = 'pointer';
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button')) return;
    arcadeAudio.unlock();
    this.pointerWorldX = this.screenToWorldX(e.clientX);
    this.pointerActive = true;
    this.lastInputMode = 'pointer';

    if (e.button === 2) {
      this.triggerDash();
      return;
    }

    this.actionHeld = true;
    this.actionJustPressed = true;
    this.actionBuffer = 0.14;
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private handlePointerUp = () => {
    this.actionHeld = false;
  };

  private handleBlur = () => {
    this.clearInputs();
  };

  private handleVisibility = () => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('pointerup', this.handlePointerUp);
  }

  // ---- Main Loop ----

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);

      this.update(dt);
      this.render();
      this.emitHud(false);

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.elapsed += dt;

    this.trauma = Math.max(0, this.trauma - dt * 2.1);
    this.wallFlashLeft = Math.max(0, this.wallFlashLeft - dt * 4.5);
    this.wallFlashRight = Math.max(0, this.wallFlashRight - dt * 4.5);
    this.wallFlashTop = Math.max(0, this.wallFlashTop - dt * 4.5);
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.4);
    this.shieldBouncePulse = Math.max(0, this.shieldBouncePulse - dt * 3.5);
    this.updatePools(dt);

    if (this.stageBannerTimer > 0) {
      this.stageBannerTimer -= dt;
      if (this.stageBannerTimer <= 0) {
        this.stageBannerText = null;
        this.hudDirty = true;
      }
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      return;
    }

    if (this.defeatBeatTimer > 0) {
      this.defeatBeatTimer -= dt;
      if (this.defeatBeatTimer <= 0 && this.phase === 'playing') {
        this.finalizeGameOver();
      }
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    const attract = this.phase === 'title';

    if (!attract) {
      this.runTimeSec += dt;
    }

    if (this.stageClearDelay > 0) {
      this.stageClearDelay -= dt;
      this.updatePaddle(dt, attract);
      if (this.stageClearDelay <= 0) {
        this.loadStage(attract ? 1 : this.stage + 1, attract);
      }
      return;
    }

    for (const b of this.bricks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
      if (b.shakeOffset > 0) b.shakeOffset = Math.max(0, b.shakeOffset - dt * 18);
    }

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) {
        this.combo = 0;
        if (this.feverActive) {
          this.feverActive = false;
        }
        this.hudDirty = true;
      }
    }

    if (this.paddleInvuln > 0) {
      this.paddleInvuln = Math.max(0, this.paddleInvuln - dt);
    }

    let buffsChanged = false;
    for (const key of ['laser', 'wide', 'shield', 'slow'] as const) {
      if (this.buffTimers[key] > 0) {
        this.buffTimers[key] = Math.max(0, this.buffTimers[key] - dt);
        buffsChanged = true;
      }
    }
    if (buffsChanged) this.hudDirty = true;

    const targetW =
      this.buffTimers.wide > 0 ? this.paddle.baseW * PADDLE_WIDE_MULT : this.paddle.baseW;
    this.paddle.w += (targetW - this.paddle.w) * Math.min(1, dt * 10);
    this.paddle.x = clampPaddleX(this.paddle.x, this.paddle.w, PLAY_LEFT, PLAY_RIGHT);

    this.updatePaddle(dt, attract);
    this.updateBalls(dt, attract);
    this.updateCapsules(dt, attract);
    this.updateProjectiles(dt, attract);
    if (this.boss) {
      this.updateBoss(dt, attract);
    }

    if (!this.boss && countBreakableBricks(this.bricks) === 0 && this.stageClearDelay <= 0) {
      this.stageClearDelay = attract ? 0.8 : 1.05;
      if (!attract) {
        arcadeAudio.playStageClear();
        const clearBonus = Math.round((500 + this.stage * 200) * this.getScoreExtraMult());
        this.addScore(clearBonus, WORLD_W / 2, WORLD_H / 2 - 40, `CLEAR +${clearBonus}`, '#a3e635', 1.3);
        this.stageBannerText = `STAGE ${this.stage} CLEARED`;
        this.stageBannerTimer = 1.1;
        this.hudDirty = true;
      }
    }

    this.actionJustPressed = false;
    if (this.actionBuffer > 0) {
      this.actionBuffer = Math.max(0, this.actionBuffer - dt);
    }
  }

  private isPaddleInvulnerable(): boolean {
    return this.paddleInvuln > 0 || this.paddle.dashInvuln > 0;
  }

  private updatePaddle(dt: number, attract: boolean): void {
    const prevX = this.paddle.x;

    if (this.paddle.dashCooldown > 0) {
      this.paddle.dashCooldown = Math.max(0, this.paddle.dashCooldown - dt);
      this.hudDirty = true;
    }
    if (this.paddle.dashInvuln > 0) {
      this.paddle.dashInvuln = Math.max(0, this.paddle.dashInvuln - dt);
    }

    if (this.paddle.dashTimer > 0) {
      this.paddle.dashTimer = Math.max(0, this.paddle.dashTimer - dt);
      this.paddle.vx = this.paddle.dashDir * DASH_SPEED;
      this.paddle.x = clampPaddleX(
        this.paddle.x + this.paddle.vx * dt,
        this.paddle.w,
        PLAY_LEFT,
        PLAY_RIGHT
      );
      this.ghostSpawnAccum += dt;
      if (this.ghostSpawnAccum >= 0.025) {
        this.ghostSpawnAccum = 0;
        const g = this.ghosts[this.ghostCursor];
        this.ghostCursor = (this.ghostCursor + 1) % GHOST_POOL_SIZE;
        g.active = true;
        g.x = this.paddle.x;
        g.y = this.paddle.y;
        g.w = this.paddle.w;
        g.h = this.paddle.h;
        g.maxLife = 0.22;
        g.life = 0.22;
      }
    } else if (attract) {
      const targetBall = this.balls.reduce<Ball | null>((best, cur) => {
        if (!best) return cur;
        return cur.y > best.y ? cur : best;
      }, null);
      const aimX = targetBall ? targetBall.x + Math.sin(this.elapsed * 2.1) * 24 : WORLD_W / 2;
      const clamped = clampPaddleX(aimX, this.paddle.w, PLAY_LEFT, PLAY_RIGHT);
      this.paddle.x += (clamped - this.paddle.x) * Math.min(1, dt * 8.5);
    } else if (this.lastInputMode === 'pointer' && this.pointerActive) {
      const target = clampPaddleX(this.pointerWorldX, this.paddle.w, PLAY_LEFT, PLAY_RIGHT);
      const maxStep = 1480 * dt;
      const diff = target - this.paddle.x;
      this.paddle.x += Math.max(-maxStep, Math.min(maxStep, diff));
    } else {
      let dir = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dir -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dir += 1;
      const targetVx = dir * PADDLE_MAX_SPEED;
      const accel = dir !== 0 ? 18 : 22;
      this.paddle.vx += (targetVx - this.paddle.vx) * Math.min(1, dt * accel);
      this.paddle.x = clampPaddleX(
        this.paddle.x + this.paddle.vx * dt,
        this.paddle.w,
        PLAY_LEFT,
        PLAY_RIGHT
      );
    }

    if ((this.lastInputMode === 'pointer' || attract) && this.paddle.dashTimer <= 0) {
      this.paddle.vx = (this.paddle.x - prevX) / Math.max(0.001, dt);
    }

    this.paddle.squashX += (1 - this.paddle.squashX) * Math.min(1, dt * 14);
    this.paddle.squashY += (1 - this.paddle.squashY) * Math.min(1, dt * 14);
    this.paddle.hitFlash = Math.max(0, this.paddle.hitFlash - dt * 5);
    this.paddle.recoilY = Math.max(0, this.paddle.recoilY - dt * 28);
    this.paddle.shieldFlash = Math.max(0, this.paddle.shieldFlash - dt * 4);
    this.paddle.laserCooldown = Math.max(0, this.paddle.laserCooldown - dt);

    const hasStuck = this.balls.some((b) => b.stuckToPaddle);
    if (!attract && (this.actionJustPressed || this.actionBuffer > 0) && hasStuck) {
      this.launchStuckBalls();
      this.actionBuffer = 0;
      this.actionJustPressed = false;
    } else if (!attract && this.buffTimers.laser > 0 && this.actionHeld && this.paddle.laserCooldown <= 0) {
      this.firePlayerLasers();
    }
  }

  private launchStuckBalls(): void {
    const speed = this.getCurrentBaseSpeed();
    for (const ball of this.balls) {
      if (!ball.stuckToPaddle) continue;
      ball.stuckToPaddle = false;
      const offsetRatio = Math.max(-0.5, Math.min(0.5, (ball.x - this.paddle.x) / (this.paddle.w * 0.5)));
      const angle = offsetRatio * 0.72 + (Math.random() * 0.16 - 0.08);
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.cos(angle) * speed;
      ball.speed = speed;
      this.paddle.squashX = 0.88;
      this.paddle.squashY = 1.24;
      this.spawnAdditiveBurst(ball.x, ball.y + ball.r, '#22d3ee', 12, 200);
    }
    arcadeAudio.playPaddle();
    this.hudDirty = true;
  }

  private firePlayerLasers(): void {
    this.paddle.laserCooldown = this.activeModSet.has('rapid_laser') ? 0.18 : 0.24;
    this.paddle.recoilY = 4.5;
    const offset = Math.max(24, this.paddle.w * 0.36);
    for (const sx of [-offset, offset]) {
      this.projectiles.push({
        x: this.paddle.x + sx,
        y: this.paddle.y - 8,
        vx: 0,
        vy: -880,
        w: 5,
        h: 22,
        fromPlayer: true,
        damage: 1,
        color: '#f43f8e',
        alive: true,
      });
      this.spawnAdditiveBurst(this.paddle.x + sx, this.paddle.y - 6, '#f43f8e', 5, 140);
    }
    arcadeAudio.playLaser();
  }

  private updateBalls(dt: number, attract: boolean): void {
    const slowMult = this.buffTimers.slow > 0 ? 0.68 : 1;
    const feverSpeedBoost = this.feverActive ? 1.08 : 1;
    const targetSpeed = this.getCurrentBaseSpeed() * slowMult * feverSpeedBoost;

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      ball.fireFlash = Math.max(0, ball.fireFlash - dt * 6);

      if (ball.stuckToPaddle) {
        ball.x = clampPaddleX(this.paddle.x + ball.stuckOffsetX, ball.r * 2, PLAY_LEFT, PLAY_RIGHT);
        ball.y = this.paddle.y - ball.r - 2;
        this.pushBallTrail(ball);
        continue;
      }

      const curMag = Math.hypot(ball.vx, ball.vy);
      if (curMag > 0.001) {
        const nextSpeed = Math.min(BALL_MAX_SPEED, curMag + (targetSpeed - curMag) * Math.min(1, dt * 2.5));
        const clamped = enforceMinVerticalSpeed(
          (ball.vx / curMag) * nextSpeed,
          (ball.vy / curMag) * nextSpeed,
          nextSpeed,
          0.26
        );
        ball.vx = clamped.vx;
        ball.vy = clamped.vy;
        ball.speed = nextSpeed;
      }

      const maxMove = Math.max(Math.abs(ball.vx * dt), Math.abs(ball.vy * dt));
      const steps = Math.max(1, Math.min(5, Math.ceil(maxMove / 7)));
      const subDt = dt / steps;

      let removed = false;
      for (let s = 0; s < steps; s++) {
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // Walls
        if (ball.x - ball.r < PLAY_LEFT) {
          ball.x = PLAY_LEFT + ball.r;
          ball.vx = Math.abs(ball.vx);
          this.wallFlashLeft = 1;
          this.spawnAdditiveBurst(PLAY_LEFT, ball.y, '#22d3ee', 6, 150);
          if (!attract) arcadeAudio.playWall();
        } else if (ball.x + ball.r > PLAY_RIGHT) {
          ball.x = PLAY_RIGHT - ball.r;
          ball.vx = -Math.abs(ball.vx);
          this.wallFlashRight = 1;
          this.spawnAdditiveBurst(PLAY_RIGHT, ball.y, '#22d3ee', 6, 150);
          if (!attract) arcadeAudio.playWall();
        }
        if (ball.y - ball.r < PLAY_TOP) {
          ball.y = PLAY_TOP + ball.r;
          ball.vy = Math.abs(ball.vy);
          this.wallFlashTop = 1;
          this.spawnAdditiveBurst(ball.x, PLAY_TOP, '#22d3ee', 6, 150);
          if (!attract) arcadeAudio.playWall();
        }

        // Bottom shield
        if (this.buffTimers.shield > 0 && ball.vy > 0 && ball.y + ball.r >= PLAY_BOTTOM - 16) {
          ball.y = PLAY_BOTTOM - 16 - ball.r;
          ball.vy = -Math.abs(ball.vy);
          this.shieldBouncePulse = 1;
          this.spawnAdditiveBurst(ball.x, PLAY_BOTTOM - 16, '#fbbf24', 16, 250);
          this.spawnRing(ball.x, PLAY_BOTTOM - 16, 52, '#fbbf24');
          if (!attract) arcadeAudio.playShieldBounce();
        }

        // Paddle collision — glowing additive neon particles burst!
        const pLeft = this.paddle.x - this.paddle.w / 2;
        if (
          ball.vy > 0 &&
          intersectCircleRect(ball.x, ball.y, ball.r, pLeft, this.paddle.y, this.paddle.w, this.paddle.h).hit
        ) {
          const bounce = computePaddleBounce(
            ball.x,
            this.paddle.x,
            this.paddle.w,
            this.paddle.vx,
            Math.max(targetSpeed, ball.speed)
          );
          ball.vx = bounce.vx;
          ball.vy = bounce.vy;
          ball.y = this.paddle.y - ball.r - 1;
          ball.fireFlash = 1;

          this.paddle.squashX = 1.18;
          this.paddle.squashY = 0.72;
          this.paddle.hitFlash = 0.9;
          this.combo = Math.max(0, this.combo - 1);
          if (this.feverActive && this.combo < this.getFeverThreshold() - 3) {
            this.feverActive = false;
          }
          this.addTrauma(0.15);
          const impactColor = this.feverActive ? '#fbbf24' : this.buffTimers.laser > 0 ? '#f43f8e' : '#22d3ee';
          this.spawnAdditiveBurst(ball.x, this.paddle.y, impactColor, 14, 240);
          this.spawnRing(ball.x, this.paddle.y, 38, impactColor);
          if (!attract) arcadeAudio.playPaddle();
        }

        // Boss collision
        if (this.boss && !this.boss.defeating) {
          this.checkBallBossCollision(ball, attract);
        }

        // Brick collision
        let hitBrickThisStep = false;
        for (const brick of this.bricks) {
          if (!brick.alive) continue;
          const hit = intersectCircleRect(ball.x, ball.y, ball.r, brick.x, brick.y, brick.w, brick.h);
          if (!hit.hit) continue;

          ball.x += hit.nx * (hit.penetration + 0.5);
          ball.y += hit.ny * (hit.penetration + 0.5);
          const refl = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);
          const safe = enforceMinVerticalSpeed(refl.vx, refl.vy, ball.speed, 0.24);
          ball.vx = safe.vx;
          ball.vy = safe.vy;
          ball.fireFlash = 0.85;

          this.damageBrick(brick, 1, attract, false, hit.contactX, hit.contactY);
          hitBrickThisStep = true;
          break;
        }
        if (hitBrickThisStep) continue;

        if (ball.y - ball.r > PLAY_BOTTOM + 24) {
          this.balls.splice(i, 1);
          removed = true;
          break;
        }
      }

      if (!removed) {
        this.pushBallTrail(ball);
        // Subtle blazing embers during Fever mode
        if (this.feverActive && Math.random() < 0.45) {
          this.spawnAdditiveBurst(ball.x, ball.y, Math.random() < 0.5 ? '#fbbf24' : '#f43f8e', 1, 75);
        }
      }
    }

    if (this.balls.length === 0) {
      if (attract) {
        this.spawnBallOnPaddle(true);
      } else {
        this.loseLife('BALL LOST');
      }
    }
  }

  private pushBallTrail(ball: Ball): void {
    ball.trailX[ball.trailHead] = ball.x;
    ball.trailY[ball.trailHead] = ball.y;
    ball.trailHead = (ball.trailHead + 1) % BALL_TRAIL_LEN;
    if (ball.trailCount < BALL_TRAIL_LEN) ball.trailCount++;
  }

  private bumpCombo(attract: boolean): void {
    if (attract) return;
    this.combo++;
    this.comboResetTimer = 3.4;
    if (!this.feverActive && this.combo >= this.getFeverThreshold()) {
      this.feverActive = true;
      this.screenFlashColor = '#fbbf24';
      this.screenFlashAlpha = 0.24;
      this.addTrauma(0.28);
      this.addPopup(WORLD_W / 2, WORLD_H / 2 - 20, 'FEVER x1.5!', '#fbbf24', 1.45);
      arcadeAudio.playFeverStart();
    }
  }

  private damageBrick(
    brick: Brick,
    dmg: number,
    attract: boolean,
    fromChain: boolean,
    contactX?: number,
    contactY?: number
  ): void {
    if (!brick.alive) return;
    const cx = contactX ?? brick.x + brick.w / 2;
    const cy = contactY ?? brick.y + brick.h / 2;

    if (brick.kind === 'bumper') {
      brick.hitFlash = 1;
      brick.shakeOffset = 4;
      this.spawnAdditiveBurst(cx, cy, '#cbd5e1', 10, 185);
      this.addTrauma(0.12);
      if (!attract) arcadeAudio.playBumper();
      return;
    }

    brick.hp -= dmg;
    brick.hitFlash = 1;
    brick.shakeOffset = 5;

    if (brick.hp > 0) {
      this.spawnAdditiveBurst(cx, cy, brick.accent, 12, 210);
      this.addTrauma(0.16);
      if (!attract) {
        this.bumpCombo(attract);
        arcadeAudio.playBrickHit(this.combo, true);
        this.addScore(
          computeBrickScore(40, this.combo, false, this.feverActive, this.getScoreExtraMult()),
          cx,
          brick.y,
          undefined,
          brick.accent
        );
      }
      return;
    }

    // Brick destroyed — rich additive-blended neon explosion!
    brick.alive = false;
    const bx = brick.x + brick.w / 2;
    const by = brick.y + brick.h / 2;
    const isExp = brick.kind === 'explosive';

    this.spawnAdditiveBurst(bx, by, brick.color, isExp ? 32 : 20, isExp ? 380 : 275);
    this.spawnAdditiveBurst(cx, cy, '#ffffff', isExp ? 10 : 5, isExp ? 240 : 170);
    this.spawnRing(bx, by, isExp ? 128 : 48, brick.color);

    if (!attract) {
      this.bumpCombo(attract);
      const basePts =
        brick.kind === 'armored' ? 180 : isExp ? 220 : brick.kind === 'carrier' ? 140 : 100;
      const pts = computeBrickScore(basePts, this.combo, fromChain, this.feverActive, this.getScoreExtraMult());
      const mult = Math.min(8, 1 + Math.floor((this.combo - 1) / 3));
      const label = this.combo >= 6 && !fromChain ? `+${pts} ×${mult}` : `+${pts}`;
      this.addScore(pts, bx, by - 6, label, this.feverActive ? '#fbbf24' : brick.color, isExp ? 1.18 : 0.94);
    }

    if (isExp) {
      this.addTrauma(0.42);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
      this.screenFlashColor = '#fb923c';
      this.screenFlashAlpha = Math.max(this.screenFlashAlpha, 0.22);
      if (!attract) arcadeAudio.playExplosion(false);

      const neighbors = collectExplosionTargets(brick, this.bricks);
      for (const n of neighbors) {
        this.damageBrick(n, 2, attract, true);
      }
    } else {
      this.addTrauma(brick.maxHp >= 2 ? 0.24 : 0.17);
      if (!attract) arcadeAudio.playBrickHit(this.combo, brick.maxHp >= 2);
    }

    const dropRate = this.activeModSet.has('extra_drops') ? 0.24 : 0.14;
    if (!attract && (brick.kind === 'carrier' || Math.random() < dropRate)) {
      const pType = brick.powerUp ?? pickPowerUp();
      this.spawnCapsule(bx, by, pType);
    }

    this.hudDirty = true;
  }

  private spawnCapsule(x: number, y: number, type: PowerUpType): void {
    if (this.capsules.length >= 6) return;
    this.capsules.push({ x, y, vy: 165, w: 50, h: 22, type, spin: 0, alive: true });
  }

  private updateCapsules(dt: number, attract: boolean): void {
    const pLeft = this.paddle.x - this.paddle.w / 2;
    const pRight = this.paddle.x + this.paddle.w / 2;

    for (let i = this.capsules.length - 1; i >= 0; i--) {
      const cap = this.capsules[i];
      cap.y += cap.vy * dt;
      cap.spin += dt * 4;

      const caught =
        cap.y + cap.h / 2 >= this.paddle.y - 4 &&
        cap.y - cap.h / 2 <= this.paddle.y + this.paddle.h + 6 &&
        cap.x + cap.w / 2 >= pLeft &&
        cap.x - cap.w / 2 <= pRight;

      if (caught) {
        this.applyPowerUp(cap.type, attract);
        this.spawnAdditiveBurst(cap.x, cap.y, POWERUP_META[cap.type].color, 18, 250);
        this.spawnRing(cap.x, cap.y, 56, POWERUP_META[cap.type].color);
        this.capsules.splice(i, 1);
        continue;
      }

      if (cap.y > PLAY_BOTTOM + 30) {
        this.capsules.splice(i, 1);
      }
    }
  }

  private applyPowerUp(type: PowerUpType, attract: boolean): void {
    if (!attract) arcadeAudio.playPowerUp();
    const meta = POWERUP_META[type];
    const pts = Math.round(150 * this.getScoreExtraMult());
    this.addScore(pts, this.paddle.x, this.paddle.y - 26, meta.label.toUpperCase(), meta.color, 1.15);

    if (type === 'multi') {
      const activeCount = this.balls.length;
      const toAdd: Ball[] = [];
      for (const ball of this.balls) {
        if (activeCount + toAdd.length >= MAX_BALLS) break;
        const baseVx = ball.stuckToPaddle ? 0 : ball.vx;
        const baseVy = ball.stuckToPaddle ? -ball.speed : ball.vy;
        ball.stuckToPaddle = false;
        const vecs = createMultiBallVectors(baseVx, baseVy, ball.speed);
        for (const v of vecs) {
          if (activeCount + toAdd.length >= MAX_BALLS) break;
          toAdd.push(this.createBall(ball.x, ball.y, v.vx, v.vy, false));
        }
      }
      this.balls.push(...toAdd);
      this.addTrauma(0.22);
    } else if (type === 'laser') {
      this.buffTimers.laser = BUFF_DURATIONS.laser;
      this.paddle.laserCooldown = 0.08;
    } else if (type === 'wide') {
      this.buffTimers.wide = BUFF_DURATIONS.wide;
    } else if (type === 'shield') {
      this.buffTimers.shield = BUFF_DURATIONS.shield;
      this.shieldBouncePulse = 0.8;
    } else if (type === 'slow') {
      this.buffTimers.slow = BUFF_DURATIONS.slow;
    } else if (type === 'life') {
      if (this.lives < MAX_LIVES) {
        this.lives++;
      } else {
        const bonus = Math.round(600 * this.getScoreExtraMult());
        this.addScore(bonus, this.paddle.x, this.paddle.y - 52, `MAX LIFE +${bonus}`, '#fb7185', 1.1);
      }
    }
    this.hudDirty = true;
  }

  private updateProjectiles(dt: number, attract: boolean): void {
    const pLeft = this.paddle.x - this.paddle.w / 2;
    const pRight = this.paddle.x + this.paddle.w / 2;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.fromPlayer) {
        if (this.boss && !this.boss.defeating && this.boss.invulnIntro <= 0 && this.boss.phaseBreakTimer <= 0) {
          let blocked = false;
          for (const sh of this.boss.shields) {
            const sx = this.boss.x + Math.cos(sh.angle) * sh.radius;
            const sy = this.boss.y + Math.sin(sh.angle) * sh.radius * 0.68;
            if (Math.abs(p.x - sx) < sh.width / 2 + 4 && Math.abs(p.y - sy) < sh.height / 2 + 10) {
              this.spawnAdditiveBurst(p.x, p.y, '#cbd5e1', 7, 160);
              blocked = true;
              break;
            }
          }
          if (blocked) {
            this.projectiles.splice(i, 1);
            continue;
          }

          if (
            Math.abs(p.x - this.boss.x) <= this.boss.w / 2 + 4 &&
            Math.abs(p.y - this.boss.y) <= this.boss.h / 2 + 8
          ) {
            this.damageBoss(p.damage, p.x, p.y, attract, true);
            this.projectiles.splice(i, 1);
            continue;
          }
        }

        let hit = false;
        for (const brick of this.bricks) {
          if (!brick.alive) continue;
          if (p.x >= brick.x - 2 && p.x <= brick.x + brick.w + 2 && p.y - p.h / 2 <= brick.y + brick.h && p.y + p.h / 2 >= brick.y) {
            this.damageBrick(brick, p.damage, attract, false, p.x, p.y);
            this.spawnAdditiveBurst(p.x, p.y, p.color, 7, 165);
            hit = true;
            break;
          }
        }
        if (hit || p.y < PLAY_TOP - 20) {
          this.projectiles.splice(i, 1);
        }
      } else {
        const hitPaddle =
          p.y + p.h / 2 >= this.paddle.y &&
          p.y - p.h / 2 <= this.paddle.y + this.paddle.h &&
          p.x >= pLeft &&
          p.x <= pRight;

        if (hitPaddle) {
          // Dash i-frames cleanly phase right through enemy projectiles!
          if (this.paddle.dashInvuln > 0) {
            this.spawnAdditiveBurst(p.x, p.y, '#22d3ee', 10, 210);
            this.addPopup(p.x, this.paddle.y - 22, 'DODGE', '#22d3ee', 0.95);
            this.projectiles.splice(i, 1);
            continue;
          }

          this.spawnAdditiveBurst(p.x, p.y, '#fb7185', 18, 250);
          this.projectiles.splice(i, 1);
          if (!attract) {
            if (this.buffTimers.shield > 0) {
              this.buffTimers.shield = Math.max(0, this.buffTimers.shield - 4);
              this.shieldBouncePulse = 1;
              this.paddle.shieldFlash = 1;
              this.addTrauma(0.24);
              arcadeAudio.playShieldBounce();
              this.addPopup(p.x, this.paddle.y - 22, 'BLOCKED', '#fbbf24', 1.0);
            } else if (!this.isPaddleInvulnerable()) {
              this.loseLife('HULL HIT');
            }
          }
          continue;
        }

        if (p.y > PLAY_BOTTOM + 24) {
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  // ---- 3-Bar Multi-Phase Boss Simulation ----

  private checkBallBossCollision(ball: Ball, attract: boolean): void {
    const boss = this.boss;
    if (!boss || boss.defeating || boss.invulnIntro > 0 || boss.phaseBreakTimer > 0) return;

    for (const sh of boss.shields) {
      const sx = boss.x + Math.cos(sh.angle) * sh.radius;
      const sy = boss.y + Math.sin(sh.angle) * sh.radius * 0.68;
      const hit = intersectCircleRect(ball.x, ball.y, ball.r, sx - sh.width / 2, sy - sh.height / 2, sh.width, sh.height);
      if (hit.hit) {
        ball.x += hit.nx * (hit.penetration + 1);
        ball.y += hit.ny * (hit.penetration + 1);
        const refl = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);
        const safe = enforceMinVerticalSpeed(refl.vx, refl.vy, ball.speed, 0.28);
        ball.vx = safe.vx;
        ball.vy = safe.vy;
        this.spawnAdditiveBurst(hit.contactX, hit.contactY, boss.accent, 10, 200);
        this.addTrauma(0.16);
        if (!attract) arcadeAudio.playBumper();
        return;
      }
    }

    const hit = intersectCircleRect(
      ball.x,
      ball.y,
      ball.r,
      boss.x - boss.w / 2,
      boss.y - boss.h / 2,
      boss.w,
      boss.h
    );
    if (hit.hit) {
      ball.x += hit.nx * (hit.penetration + 1.5);
      ball.y += hit.ny * (hit.penetration + 1.5);
      const refl = reflectVelocity(ball.vx, ball.vy, hit.nx, hit.ny);
      const safe = enforceMinVerticalSpeed(refl.vx, refl.vy, ball.speed, 0.3);
      ball.vx = safe.vx;
      ball.vy = safe.vy;
      ball.fireFlash = 1;
      this.damageBoss(2, hit.contactX, hit.contactY, attract, false);
    }
  }

  private damageBoss(dmg: number, x: number, y: number, attract: boolean, fromLaser: boolean): void {
    const boss = this.boss;
    if (!boss || boss.defeating || boss.phaseBreakTimer > 0) return;

    const result = applyBossPhaseDamage(boss.barHp, boss.phase, dmg);
    boss.barHp = result.barHp;
    boss.hp = result.totalHp;
    boss.hitFlash = 1;

    this.spawnAdditiveBurst(x, y, boss.color, fromLaser ? 8 : 22, fromLaser ? 190 : 320);
    if (!fromLaser) {
      this.spawnRing(x, y, 60, boss.accent);
      this.addTrauma(0.32);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
    } else {
      this.addTrauma(0.1);
    }

    if (!attract) {
      const pts = Math.round((fromLaser ? 90 : 260) * this.getScoreExtraMult());
      this.addScore(pts, x, y - 10, `+${pts}`, boss.accent, fromLaser ? 0.85 : 1.08);
    }

    if (result.phaseBroken) {
      boss.phase = result.phase;
      boss.color = BOSS_PHASE_COLORS[boss.phase].color;
      boss.displayBarHp = boss.barMaxHp[boss.phase - 1];
      boss.phaseBreakTimer = 0.85;
      boss.beam = null;
      boss.windupTimer = 0;
      boss.attackCooldown = 1.05;
      boss.pattern = boss.phase === 2 ? 'summon' : 'beam';
      boss.patternTimer = 0;
      this.projectiles = this.projectiles.filter((p) => p.fromPlayer);
      this.hitstopTimer = 0.055;
      this.trauma = 0.72;
      this.screenFlashColor = boss.color;
      this.screenFlashAlpha = 0.36;
      this.spawnAdditiveBurst(boss.x, boss.y, boss.color, 44, 420);
      this.spawnRing(boss.x, boss.y, 190, boss.color);
      this.stageBannerText = `PHASE ${boss.phase} · ${BOSS_PHASE_COLORS[boss.phase].label}`;
      this.stageBannerTimer = 1.65;
      if (!attract) {
        arcadeAudio.playBossPhaseBreak();
        const phaseBonus = Math.round(750 * this.getScoreExtraMult());
        this.addScore(phaseBonus, boss.x, boss.y - 26, `PHASE BREAK +${phaseBonus}`, boss.color, 1.32);
      }
      this.hudDirty = true;
      return;
    }

    if (result.defeated) {
      boss.defeating = true;
      boss.defeatTimer = 1.35;
      boss.beam = null;
      this.projectiles = this.projectiles.filter((p) => p.fromPlayer);
      this.hitstopTimer = 0.08;
      this.trauma = 0.9;
      this.screenFlashColor = '#ffffff';
      this.screenFlashAlpha = 0.45;
      this.spawnAdditiveBurst(boss.x, boss.y, '#fef08a', 52, 460);
      this.spawnRing(boss.x, boss.y, 280, boss.color);
      if (!attract) {
        arcadeAudio.playExplosion(true);
        this.bossesDefeated++;
        const bonus = Math.round((2000 + boss.tier * 1000) * this.getScoreExtraMult());
        this.addScore(bonus, boss.x, boss.y - 24, `BOSS KO +${bonus}`, '#fbbf24', 1.48);
      }
      for (const b of this.bricks) {
        if (b.alive && b.kind !== 'bumper') {
          b.alive = false;
          this.spawnAdditiveBurst(b.x + b.w / 2, b.y + b.h / 2, b.color, 14, 240);
        }
      }
    } else if (!attract) {
      arcadeAudio.playBossHit();
    }

    this.hudDirty = true;
  }

  private updateBoss(dt: number, attract: boolean): void {
    const boss = this.boss;
    if (!boss) return;

    boss.hitFlash = Math.max(0, boss.hitFlash - dt * 5.5);
    const activeHp = boss.barHp[boss.phase - 1];
    boss.displayBarHp += (activeHp - boss.displayBarHp) * Math.min(1, dt * 4.5);

    if (boss.defeating) {
      boss.defeatTimer -= dt;
      if (Math.random() < 0.45) {
        const rx = boss.x + (Math.random() - 0.5) * boss.w;
        const ry = boss.y + (Math.random() - 0.5) * boss.h;
        this.spawnAdditiveBurst(rx, ry, Math.random() < 0.5 ? boss.color : '#fef08a', 18, 340);
        this.spawnRing(rx, ry, 76, boss.accent);
        this.addTrauma(0.28);
        if (!attract && Math.random() < 0.25) arcadeAudio.playExplosion(false);
      }
      if (boss.defeatTimer <= 0) {
        this.boss = null;
        this.hudDirty = true;
      }
      return;
    }

    if (boss.invulnIntro > 0) {
      boss.invulnIntro -= dt;
      boss.y += (boss.baseY - boss.y) * Math.min(1, dt * 4.2);
      return;
    }

    if (boss.phaseBreakTimer > 0) {
      boss.phaseBreakTimer -= dt;
      if (Math.random() < 0.35) {
        this.spawnAdditiveBurst(
          boss.x + (Math.random() - 0.5) * boss.w,
          boss.y + (Math.random() - 0.5) * boss.h,
          boss.color,
          6,
          240
        );
      }
      return;
    }

    // Horizontal patrol speeds up with each broken health bar
    const phaseSpeedMult = boss.phase === 1 ? 1.0 : boss.phase === 2 ? 1.32 : 1.62;
    boss.x += boss.moveDir * boss.moveSpeed * phaseSpeedMult * dt;
    const minX = PLAY_LEFT + boss.w / 2 + 34;
    const maxX = PLAY_RIGHT - boss.w / 2 - 34;
    if (boss.x <= minX) {
      boss.x = minX;
      boss.moveDir = 1;
    } else if (boss.x >= maxX) {
      boss.x = maxX;
      boss.moveDir = -1;
    }
    boss.y = boss.baseY + Math.sin(this.elapsed * (2.0 + boss.phase * 0.45)) * 10;

    // Shields spin faster in Phase 2 & 3
    const spinSpeed = 1.2 + boss.phase * 0.55;
    for (const sh of boss.shields) {
      sh.angle += spinSpeed * dt;
    }

    // Rail beam update
    if (boss.beam) {
      boss.beam.timer += dt;
      if (!boss.beam.active && boss.beam.timer >= boss.beam.windup) {
        boss.beam.active = true;
        this.addTrauma(0.45);
        if (!attract) arcadeAudio.playExplosion(false);
      }
      if (boss.beam.active) {
        const hitBeam = Math.abs(this.paddle.x - boss.beam.x) < boss.beam.width / 2 + this.paddle.w / 2 - 10;
        if (!attract && hitBeam && !this.isPaddleInvulnerable()) {
          if (this.buffTimers.shield > 0) {
            this.buffTimers.shield = 0;
            this.paddleInvuln = 1.1;
            this.addTrauma(0.32);
            arcadeAudio.playShieldBounce();
            this.addPopup(this.paddle.x, this.paddle.y - 24, 'SHIELD SHATTER', '#fbbf24', 1.1);
          } else {
            this.loseLife('BEAM HIT');
          }
        }
      }
      if (boss.beam.timer >= boss.beam.windup + boss.beam.duration) {
        boss.beam = null;
      }
    }

    // Pattern rotation
    boss.patternTimer += dt;
    if (boss.patternTimer >= 6.4) {
      boss.patternTimer = 0;
      const order: BossEntity['pattern'][] =
        boss.phase === 1 ? ['volley', 'summon'] : ['volley', 'beam', 'summon'];
      const curIdx = order.indexOf(boss.pattern);
      boss.pattern = order[(curIdx + 1) % order.length];
      boss.attackCooldown = 0.65;
      boss.windupTimer = 0;
      this.hudDirty = true;
    }

    if (boss.windupTimer > 0) {
      boss.windupTimer -= dt;
      if (boss.windupTimer <= 0) {
        if (boss.pattern === 'volley') {
          const speed = 320 + boss.tier * 24 + (boss.phase - 1) * 45;
          const spread =
            boss.phase === 1 ? [-0.22, 0.22] : boss.phase === 2 ? [-0.3, 0, 0.3] : [-0.42, -0.2, 0, 0.2, 0.42];
          for (const ang of spread) {
            this.projectiles.push({
              x: boss.x + ang * 70,
              y: boss.y + boss.h / 2 + 8,
              vx: Math.sin(ang) * speed,
              vy: Math.cos(ang) * speed,
              w: 10,
              h: 18,
              fromPlayer: false,
              damage: 1,
              color: boss.color,
              alive: true,
            });
          }
          this.spawnAdditiveBurst(boss.x, boss.y + boss.h / 2, boss.color, 14, 240);
          if (!attract) arcadeAudio.playLaser();
        } else if (boss.pattern === 'summon') {
          const added = spawnBossSummonBricks(this.bricks, this.nextBrickId);
          this.nextBrickId += added.length;
          for (const b of added) {
            this.bricks.push(b);
            this.spawnRing(b.x + b.w / 2, b.y + b.h / 2, 48, b.color);
          }
        }
        boss.attackCooldown =
          boss.pattern === 'volley' ? Math.max(1.05, 2.0 - (boss.phase - 1) * 0.38) : 3.0;
      }
      return;
    }

    boss.attackCooldown -= dt;
    if (boss.attackCooldown <= 0 && !boss.beam) {
      if (boss.pattern === 'beam') {
        boss.beam = {
          x: Math.max(PLAY_LEFT + 70, Math.min(PLAY_RIGHT - 70, this.paddle.x)),
          width: 44 + (boss.phase === 3 ? 12 : 0),
          timer: 0,
          windup: boss.phase === 3 ? 0.72 : 0.85,
          duration: 0.65,
          active: false,
        };
        if (!attract) arcadeAudio.playBossTelegraph();
        boss.attackCooldown = 2.6;
      } else {
        boss.windupTimer = boss.pattern === 'volley' ? 0.5 : 0.45;
        boss.volleyTargetX = this.paddle.x;
        if (!attract) arcadeAudio.playBossTelegraph();
      }
    }
  }

  private loseLife(reason: string): void {
    if (this.defeatBeatTimer > 0) return;
    this.lives = Math.max(0, this.lives - 1);
    this.combo = 0;
    this.feverActive = false;
    this.trauma = 0.65;
    this.screenFlashColor = '#f43f8e';
    this.screenFlashAlpha = 0.34;
    this.paddleInvuln = 1.4;
    this.projectiles = this.projectiles.filter((p) => p.fromPlayer);
    this.addPopup(this.paddle.x, this.paddle.y - 28, reason, '#fb7185', 1.25);
    arcadeAudio.playLifeLost();

    if (this.lives <= 0) {
      this.defeatBeatTimer = 0.55;
      this.hudDirty = true;
      return;
    }

    this.spawnBallOnPaddle(false);
    this.hudDirty = true;
  }

  private finalizeGameOver(): void {
    this.phase = 'gameover';
    this.clearInputs();
    this.qualifiesForBoard = canSaveScore(this.score);
    this.bestScore = Math.max(this.bestScore, Math.round(this.score));

    if (this.mode === 'daily' && this.dailyRecord) {
      const saved = recordDailyRun(
        this.dailyRecord.dateKey,
        this.score,
        this.stage,
        this.bossesDefeated
      );
      this.dailyRecord = saved.record;
      this.dailyStreakCount = getActiveStreakCount(saved.streak, saved.record.dateKey);
      const ranked = buildRankedDailyLadder(
        saved.record.rivals,
        Math.max(this.score, saved.record.personalBest),
        saved.record.personalBestStage,
        saved.record.personalBestBosses
      );
      this.dailyRank = ranked.rank;
      this.dailyNextRivalGap = ranked.nextRivalGap;
    }

    this.syncBodyState();
    this.emitHud(true);
  }

  private addScore(
    amount: number,
    x: number,
    y: number,
    text?: string,
    color = '#ffffff',
    scale = 1
  ): void {
    this.score += amount;
    if (this.score > this.bestScore) {
      this.bestScore = Math.round(this.score);
    }
    if (text) {
      this.addPopup(x, y, text, color, scale);
    }
    document.body.dataset.score = String(Math.round(this.score));
    this.hudDirty = true;
  }

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  // ---- Zero-GC Additive Particle Pools ----

  private spawnAdditiveBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    maxSpeed: number
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.3 + Math.random() * 0.7) * maxSpeed;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = 2 + Math.random() * 3;
      p.glowSize = 14 + Math.random() * 20;
      p.maxLife = 0.28 + Math.random() * 0.36;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 0.92;
      p.spark = Math.random() > 0.3;
    }
  }

  private spawnRing(x: number, y: number, maxR: number, color: string): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % RING_POOL_SIZE;
    r.active = true;
    r.x = x;
    r.y = y;
    r.r = 10;
    r.maxR = maxR;
    r.maxLife = 0.36;
    r.life = r.maxLife;
    r.color = color;
  }

  private addPopup(x: number, y: number, text: string, color: string, scale = 1): void {
    const pop = this.popups[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % POPUP_POOL_SIZE;
    pop.active = true;
    pop.x = Math.max(PLAY_LEFT + 58, Math.min(PLAY_RIGHT - 58, x));
    pop.y = y;
    pop.vy = -58;
    pop.text = text;
    pop.color = color;
    pop.maxLife = 0.74;
    pop.life = pop.maxLife;
    pop.scale = scale;
  }

  private updatePools(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
    }

    for (const g of this.ghosts) {
      if (!g.active) continue;
      g.life -= dt;
      if (g.life <= 0) g.active = false;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.r = 8 + (r.maxR - 8) * (1 - Math.pow(1 - prog, 2.6));
    }

    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.92, dt * 60);
    }
  }

  // ---- HUD Throttling ----

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && !this.hudDirty && now - this.lastHudEmit < 120) {
      return;
    }
    this.hudDirty = false;
    this.lastHudEmit = now;

    const activeBuffs: ActiveBuff[] = [];
    for (const type of ['laser', 'wide', 'shield', 'slow'] as const) {
      if (this.buffTimers[type] > 0) {
        activeBuffs.push({
          type,
          remaining: this.buffTimers[type],
          duration: BUFF_DURATIONS[type],
        });
      }
    }

    const patternLabels: Record<BossEntity['pattern'], string> = {
      volley: 'PLASMA VOLLEY',
      beam: 'RAIL BEAM',
      summon: 'DRONE SUMMON',
    };

    const thresh = this.getFeverThreshold();
    const feverHeat = this.feverActive
      ? Math.max(0, Math.min(1, this.comboResetTimer / 3.4))
      : Math.max(0, Math.min(1, this.combo / thresh));

    this.onHudChange({
      phase: this.phase,
      mode: this.mode,
      dailyDateKey: this.dailyRecord?.dateKey ?? null,
      dailyModifiers: this.dailyRecord ? [...this.dailyRecord.modifiers] : [],
      dailyBonusMult: this.dailyRecord?.totalBonusMult ?? 1,
      dailyStreak: this.dailyStreakCount,
      dailyBestScore: this.dailyRecord?.personalBest ?? 0,
      dailyRank: this.dailyRank,
      dailyTotalEntries: this.dailyRecord ? this.dailyRecord.rivals.length + 1 : 0,
      dailyNextRivalGap: this.dailyNextRivalGap,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      stage: this.stage,
      stageName: getStageName(this.stage),
      lives: this.lives,
      maxLives: MAX_LIVES,
      combo: this.combo,
      feverActive: this.feverActive,
      feverHeat,
      dashReadyPct: Math.max(0, Math.min(1, 1 - this.paddle.dashCooldown / DASH_COOLDOWN)),
      bricksRemaining: countBreakableBricks(this.bricks),
      bossesDefeated: this.bossesDefeated,
      isBossStage: Boolean(this.boss),
      bossName: this.boss?.name ?? null,
      bossPhase: this.boss?.phase ?? 1,
      bossBarHp: this.boss ? [this.boss.barHp[0], this.boss.barHp[1], this.boss.barHp[2]] : [0, 0, 0],
      bossBarMaxHp: this.boss
        ? [this.boss.barMaxHp[0], this.boss.barMaxHp[1], this.boss.barMaxHp[2]]
        : [1, 1, 1],
      bossDisplayBarHp: this.boss ? this.boss.displayBarHp : 0,
      bossHp: this.boss ? Math.round(this.boss.hp) : 0,
      bossMaxHp: this.boss ? Math.round(this.boss.maxHp) : 1,
      bossPatternLabel: this.boss ? patternLabels[this.boss.pattern] : '',
      muted: arcadeAudio.isMuted(),
      activeBuffs,
      ballOnPaddle: this.balls.some((b) => b.stuckToPaddle),
      laserReady: this.buffTimers.laser > 0,
      stageBanner: this.stageBannerText,
      runTimeSec: this.runTimeSec,
      qualifiesForBoard: this.qualifiesForBoard,
      scoreSaved: this.scoreSaved,
      lastSavedId: this.lastSavedId,
    });
  }

  // ---- Rendering ----

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = '#04070f';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const shakeMag = this.trauma * this.trauma * 15;
    const shakeX = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;

    ctx.save();
    ctx.translate(this.offsetX + shakeX * this.scale, this.offsetY + shakeY * this.scale);
    ctx.scale(this.scale, this.scale);

    this.drawArenaBackground(ctx);
    this.drawWalls(ctx);
    this.drawShieldBarrier(ctx);
    this.drawBricks(ctx);
    if (this.boss) this.drawBoss(ctx, this.boss);
    this.drawCapsules(ctx);
    this.drawProjectiles(ctx);
    this.drawDashGhosts(ctx);
    this.drawPaddle(ctx);
    this.drawBalls(ctx);
    this.drawAdditiveParticlesAndRings(ctx);
    this.drawPopups(ctx);

    if (this.screenFlashAlpha > 0.01) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha * 0.4;
      ctx.fillRect(PLAY_LEFT, PLAY_TOP, PLAY_RIGHT - PLAY_LEFT, PLAY_BOTTOM - PLAY_TOP);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private drawArenaBackground(ctx: CanvasRenderingContext2D): void {
    const bgGrad = ctx.createLinearGradient(0, PLAY_TOP, 0, WORLD_H);
    bgGrad.addColorStop(0, '#091022');
    bgGrad.addColorStop(0.55, '#070b18');
    bgGrad.addColorStop(1, '#050812');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(PLAY_LEFT, PLAY_TOP, PLAY_RIGHT - PLAY_LEFT, PLAY_BOTTOM - PLAY_TOP);

    ctx.strokeStyle = this.feverActive
      ? 'rgba(251, 191, 36, 0.068)'
      : 'rgba(56, 189, 248, 0.048)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = PLAY_LEFT + 48; x < PLAY_RIGHT; x += 48) {
      ctx.moveTo(x, PLAY_TOP);
      ctx.lineTo(x, PLAY_BOTTOM);
    }
    for (let y = PLAY_TOP + 48; y < PLAY_BOTTOM; y += 48) {
      ctx.moveTo(PLAY_LEFT, y);
      ctx.lineTo(PLAY_RIGHT, y);
    }
    ctx.stroke();

    const aura = ctx.createRadialGradient(WORLD_W / 2, 180, 20, WORLD_W / 2, 180, 420);
    if (this.boss) {
      aura.addColorStop(0, this.hexToRgba(this.boss.color, 0.16));
      aura.addColorStop(1, 'rgba(0,0,0,0)');
    } else if (this.feverActive) {
      aura.addColorStop(0, 'rgba(251, 191, 36, 0.14)');
      aura.addColorStop(1, 'rgba(251, 191, 36, 0)');
    } else {
      aura.addColorStop(0, 'rgba(34, 211, 238, 0.09)');
      aura.addColorStop(1, 'rgba(34, 211, 238, 0)');
    }
    ctx.fillStyle = aura;
    ctx.fillRect(PLAY_LEFT, PLAY_TOP, PLAY_RIGHT - PLAY_LEFT, 480);

    if (this.buffTimers.slow > 0) {
      ctx.fillStyle = 'rgba(167, 139, 250, 0.06)';
      ctx.fillRect(PLAY_LEFT, PLAY_TOP, PLAY_RIGHT - PLAY_LEFT, PLAY_BOTTOM - PLAY_TOP);
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(PLAY_LEFT - 8, PLAY_TOP - 8, 8, PLAY_BOTTOM - PLAY_TOP + 8);
    ctx.fillRect(PLAY_RIGHT, PLAY_TOP - 8, 8, PLAY_BOTTOM - PLAY_TOP + 8);
    ctx.fillRect(PLAY_LEFT - 8, PLAY_TOP - 8, PLAY_RIGHT - PLAY_LEFT + 16, 8);

    const baseColor = this.feverActive ? 'rgba(251, 191, 36, 0.55)' : 'rgba(34, 211, 238, 0.34)';
    const drawRail = (x1: number, y1: number, x2: number, y2: number, flash: number) => {
      ctx.strokeStyle = flash > 0.05 ? `rgba(224, 242, 254, ${0.45 + flash * 0.55})` : baseColor;
      ctx.lineWidth = 2 + flash * 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    drawRail(PLAY_LEFT, PLAY_TOP, PLAY_LEFT, PLAY_BOTTOM, this.wallFlashLeft);
    drawRail(PLAY_RIGHT, PLAY_TOP, PLAY_RIGHT, PLAY_BOTTOM, this.wallFlashRight);
    drawRail(PLAY_LEFT, PLAY_TOP, PLAY_RIGHT, PLAY_TOP, this.wallFlashTop);

    ctx.fillStyle = this.feverActive ? '#fbbf24' : '#22d3ee';
    ctx.fillRect(PLAY_LEFT - 2, PLAY_TOP - 2, 10, 4);
    ctx.fillRect(PLAY_RIGHT - 8, PLAY_TOP - 2, 10, 4);
  }

  private drawShieldBarrier(ctx: CanvasRenderingContext2D): void {
    if (this.buffTimers.shield <= 0) return;
    const y = PLAY_BOTTOM - 16;
    const flicker = this.buffTimers.shield < 3 ? (Math.sin(this.elapsed * 22) > 0 ? 1 : 0.3) : 1;
    const pulse = this.shieldBouncePulse;

    ctx.save();
    ctx.globalAlpha = flicker;
    ctx.fillStyle = `rgba(251, 191, 36, ${0.14 + pulse * 0.22})`;
    ctx.fillRect(PLAY_LEFT, y, PLAY_RIGHT - PLAY_LEFT, 16);
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.28 + pulse * 0.22})`;
    ctx.lineWidth = 10 + pulse * 6;
    ctx.beginPath();
    ctx.moveTo(PLAY_LEFT, y);
    ctx.lineTo(PLAY_RIGHT, y);
    ctx.stroke();
    ctx.strokeStyle = pulse > 0.1 ? '#fef08a' : '#fbbf24';
    ctx.lineWidth = 3 + pulse * 3;
    ctx.beginPath();
    ctx.moveTo(PLAY_LEFT, y);
    ctx.lineTo(PLAY_RIGHT, y);
    ctx.stroke();
    ctx.restore();
  }

  private drawBricks(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bricks) {
      if (!b.alive) continue;
      const ox = b.shakeOffset > 0 ? (Math.random() - 0.5) * b.shakeOffset : 0;
      const x = b.x + ox;
      const y = b.y;
      const w = b.w;
      const h = b.h;

      ctx.save();
      this.roundRect(ctx, x, y, w, h, 4);

      if (b.hitFlash > 0.25) {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        if (b.kind === 'bumper') {
          g.addColorStop(0, '#64748b');
          g.addColorStop(1, '#1e293b');
        } else if (b.kind === 'armored') {
          g.addColorStop(0, b.color);
          g.addColorStop(1, '#1e293b');
        } else {
          g.addColorStop(0, b.color);
          g.addColorStop(1, this.darkenHex(b.color, 0.45));
        }
        ctx.fillStyle = g;
        ctx.fill();

        ctx.strokeStyle = b.kind === 'bumper' ? '#cbd5e1' : b.accent;
        ctx.lineWidth = b.kind === 'armored' ? 1.8 : 1.1;
        ctx.globalAlpha = b.kind === 'bumper' ? 0.72 : 0.65;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        this.roundRect(ctx, x + 3, y + 2, w - 6, 5, 2);
        ctx.fill();
      }

      const cx = x + w / 2;
      const cy = y + h / 2;

      if (b.kind === 'explosive' && b.hitFlash <= 0.25) {
        const pulse = 0.6 + Math.sin(this.elapsed * 9 + b.id) * 0.4;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 7);
        ctx.lineTo(cx + 8, cy);
        ctx.lineTo(cx, cy + 7);
        ctx.lineTo(cx - 8, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (b.kind === 'carrier' && b.hitFlash <= 0.25) {
        const pColor = b.powerUp ? POWERUP_META[b.powerUp].color : '#22d3ee';
        ctx.fillStyle = 'rgba(6, 9, 19, 0.74)';
        ctx.fillRect(cx - 20, cy - 7, 40, 14);
        ctx.fillStyle = pColor;
        ctx.font = '700 8.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.powerUp ? POWERUP_META[b.powerUp].short : 'PWR', cx, cy + 0.5);
      } else if (b.kind === 'bumper') {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(x + 9, cy, 2.2, 0, Math.PI * 2);
        ctx.arc(x + w - 9, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'armored' && b.hp < b.maxHp) {
        ctx.strokeStyle = '#060913';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - 14, y + 3);
        ctx.lineTo(cx - 4, cy + 1);
        ctx.lineTo(cx + 3, cy - 4);
        ctx.lineTo(cx + 12, y + h - 3);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, boss: BossEntity): void {
    if (boss.beam) {
      const { x, width, timer, windup, active } = boss.beam;
      ctx.save();
      if (!active) {
        const prog = Math.min(1, timer / windup);
        const blink = Math.sin(this.elapsed * 32) > 0 ? 1 : 0.45;
        ctx.fillStyle = `rgba(244, 63, 142, ${(0.08 + prog * 0.16) * blink})`;
        ctx.fillRect(x - width / 2, boss.y, width, PLAY_BOTTOM - boss.y);

        ctx.strokeStyle = `rgba(251, 113, 133, ${0.4 + prog * 0.6})`;
        ctx.setLineDash([10, 8]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - width / 2, boss.y);
        ctx.lineTo(x - width / 2, PLAY_BOTTOM);
        ctx.moveTo(x + width / 2, boss.y);
        ctx.lineTo(x + width / 2, PLAY_BOTTOM);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1 + prog * 3;
        ctx.beginPath();
        ctx.moveTo(x, boss.y);
        ctx.lineTo(x, PLAY_BOTTOM);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(244, 63, 142, 0.72)';
        ctx.fillRect(x - width / 2, boss.y, width, PLAY_BOTTOM - boss.y);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - width * 0.24, boss.y, width * 0.48, PLAY_BOTTOM - boss.y);
      }
      ctx.restore();
    }

    if (boss.windupTimer > 0 && boss.pattern === 'volley') {
      ctx.save();
      ctx.strokeStyle = boss.color;
      ctx.globalAlpha = 0.55 + Math.sin(this.elapsed * 36) * 0.3;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      const spread =
        boss.phase === 1 ? [-0.22, 0.22] : boss.phase === 2 ? [-0.3, 0, 0.3] : [-0.42, -0.2, 0, 0.2, 0.42];
      for (const ang of spread) {
        ctx.beginPath();
        ctx.moveTo(boss.x + ang * 70, boss.y + boss.h / 2);
        ctx.lineTo(boss.x + ang * 70 + Math.sin(ang) * 260, boss.y + boss.h / 2 + Math.cos(ang) * 260);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    for (const sh of boss.shields) {
      const sx = boss.x + Math.cos(sh.angle) * sh.radius;
      const sy = boss.y + Math.sin(sh.angle) * sh.radius * 0.68;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = boss.accent;
      ctx.lineWidth = 2;
      this.roundRect(ctx, -sh.width / 2, -sh.height / 2, sh.width, sh.height, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(boss.x, boss.y);
    const hw = boss.w / 2;
    const hh = boss.h / 2;
    const flash = boss.hitFlash > 0.2 || (boss.phaseBreakTimer > 0 && Math.sin(this.elapsed * 42) > 0);

    ctx.beginPath();
    ctx.moveTo(-hw + 18, -hh);
    ctx.lineTo(hw - 18, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(hw - 20, hh);
    ctx.lineTo(-hw + 20, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();

    ctx.fillStyle = flash ? '#ffffff' : '#111827';
    ctx.fill();
    ctx.strokeStyle = flash ? '#fef08a' : boss.color;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.stroke();

    if (!flash) {
      ctx.fillStyle = boss.accent;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(-hw + 22, -6, 20, 12);
      ctx.fillRect(hw - 42, -6, 20, 12);
      ctx.globalAlpha = 1;
    }

    // 3 tiny diegetic phase pips across boss top rim
    for (let i = 0; i < 3; i++) {
      const alive = boss.barHp[i] > 0;
      const px = (i - 1) * 18;
      ctx.fillStyle = alive ? BOSS_PHASE_COLORS[(i + 1) as 1 | 2 | 3].color : '#1e293b';
      ctx.fillRect(px - 6, -hh + 6, 12, 4);
    }

    const pulse = 1 + Math.sin(this.elapsed * (7 + boss.phase * 2)) * 0.14 + (boss.windupTimer > 0 ? 0.35 : 0);
    ctx.fillStyle = flash ? '#fef08a' : boss.color;
    ctx.beginPath();
    ctx.moveTo(0, -15 * pulse);
    ctx.lineTo(17 * pulse, 0);
    ctx.lineTo(0, 15 * pulse);
    ctx.lineTo(-17 * pulse, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawCapsules(ctx: CanvasRenderingContext2D): void {
    for (const cap of this.capsules) {
      const meta = POWERUP_META[cap.type];
      ctx.save();
      ctx.translate(cap.x, cap.y);
      const pulse = 1 + Math.sin(cap.spin) * 0.06;
      ctx.scale(pulse, 1);

      this.roundRect(ctx, -cap.w / 2 - 2, -cap.h / 2 - 2, cap.w + 4, cap.h + 4, 13);
      ctx.fillStyle = meta.bg;
      ctx.fill();

      ctx.fillStyle = '#0b1224';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2;
      this.roundRect(ctx, -cap.w / 2, -cap.h / 2, cap.w, cap.h, 11);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.color;
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.short, 0, 0.5);
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.fromPlayer) {
        ctx.fillStyle = 'rgba(244, 63, 142, 0.28)';
        ctx.fillRect(-p.w / 2 - 3, -p.h / 2 - 2, p.w + 6, p.h + 4);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-1.5, -p.h / 2 + 2, 3, p.h - 4);
      } else {
        ctx.fillStyle = 'rgba(244, 63, 142, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, p.h / 2);
        ctx.lineTo(p.w / 2 + 2, -2);
        ctx.lineTo(0, -p.h / 2);
        ctx.lineTo(-p.w / 2 - 2, -2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawDashGhosts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const g of this.ghosts) {
      if (!g.active) continue;
      const alpha = (g.life / g.maxLife) * 0.45;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#22d3ee';
      this.roundRect(ctx, g.x - g.w / 2, g.y, g.w, g.h, 8);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPaddle(ctx: CanvasRenderingContext2D): void {
    const p = this.paddle;
    const blink = this.paddleInvuln > 0 && this.paddle.dashInvuln <= 0 && Math.sin(this.elapsed * 28) > 0;
    const dashing = p.dashInvuln > 0;
    const hasLaser = this.buffTimers.laser > 0;
    const hasWide = this.buffTimers.wide > 0;

    ctx.save();
    ctx.translate(p.x, p.y + p.h / 2 + p.recoilY);
    ctx.scale(p.squashX, p.squashY);
    if (blink) ctx.globalAlpha = 0.5;

    const hw = p.w / 2;
    const hh = p.h / 2;
    const accent = dashing
      ? '#e0f2fe'
      : hasLaser
        ? '#f43f8e'
        : hasWide
          ? '#a3e635'
          : this.feverActive
            ? '#fbbf24'
            : '#22d3ee';

    this.roundRect(ctx, -hw - 3, -hh - 3, p.w + 6, p.h + 6, 11);
    ctx.fillStyle = accent;
    ctx.globalAlpha = (blink ? 0.5 : 1) * (dashing ? 0.36 : 0.22);
    ctx.fill();
    ctx.globalAlpha = blink ? 0.5 : 1;

    const grad = ctx.createLinearGradient(0, -hh, 0, hh);
    grad.addColorStop(0, p.hitFlash > 0.25 || dashing ? '#ffffff' : '#e2e8f0');
    grad.addColorStop(0.55, p.hitFlash > 0.25 ? '#cffafe' : '#334155');
    grad.addColorStop(1, '#0f172a');

    this.roundRect(ctx, -hw, -hh, p.w, p.h, 8);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = p.shieldFlash > 0.1 ? '#fbbf24' : accent;
    ctx.lineWidth = dashing ? 2.8 : 2;
    ctx.stroke();

    ctx.fillStyle = accent;
    this.roundRect(ctx, -hw + 2, -hh + 3, 14, p.h - 6, 4);
    ctx.fill();
    this.roundRect(ctx, hw - 16, -hh + 3, 14, p.h - 6, 4);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-18, -hh + 4, 36, p.h - 8);
    ctx.fillStyle = accent;
    ctx.fillRect(-12, -1.5, 24, 3);

    if (hasLaser) {
      const lx = Math.max(24, hw * 0.72);
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#f43f8e';
      ctx.lineWidth = 1.6;
      for (const sx of [-lx, lx]) {
        ctx.fillRect(sx - 4.5, -hh - 10, 9, 12);
        ctx.strokeRect(sx - 4.5, -hh - 10, 9, 12);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(sx - 1.5, -hh - 12, 3, 3);
        ctx.fillStyle = '#1e293b';
      }
    }

    // Diegetic slim dash cooldown bar tucked right below paddle
    if (this.phase === 'playing' && p.dashCooldown > 0) {
      const ready = Math.max(0, Math.min(1, 1 - p.dashCooldown / DASH_COOLDOWN));
      const bw = p.w * 0.6;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(-bw / 2, hh + 5, bw, 3);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(-bw / 2, hh + 5, bw * ready, 3);
    }

    ctx.restore();
  }

  private drawBalls(ctx: CanvasRenderingContext2D): void {
    const slow = this.buffTimers.slow > 0;
    const trailColor = this.feverActive ? '#fbbf24' : slow ? '#a78bfa' : '#22d3ee';
    const coreColor = this.feverActive ? '#f43f8e' : trailColor;

    // Additive blazing ball trails
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sprite = this.getGlowSprite(trailColor);
    const feverSprite = this.feverActive ? this.getGlowSprite('#f43f8e') : null;

    for (const ball of this.balls) {
      for (let i = 0; i < ball.trailCount; i++) {
        const idx = (ball.trailHead - ball.trailCount + i + BALL_TRAIL_LEN) % BALL_TRAIL_LEN;
        const frac = (i + 1) / ball.trailCount;
        const s = ball.r * (this.feverActive ? 3.8 : 2.6) * frac;
        ctx.globalAlpha = frac * (this.feverActive ? 0.42 : 0.28);
        const tex = feverSprite && i % 2 === 0 ? feverSprite : sprite;
        ctx.drawImage(tex, ball.trailX[idx] - s / 2, ball.trailY[idx] - s / 2, s, s);
      }

      const halo = ball.r * (3.6 + ball.fireFlash * 1.4);
      ctx.globalAlpha = 0.72;
      ctx.drawImage(sprite, ball.x - halo / 2, ball.y - halo / 2, halo, halo);
    }
    ctx.restore();

    // Crisp solid ball core
    for (const ball of this.balls) {
      ctx.fillStyle = ball.fireFlash > 0.2 ? '#ffffff' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  /**
   * Dedicated additive-blended ('lighter') neon particle & shockwave pass.
   * Pre-baked radial glow sprites + streak sparks brighten authentically when overlapping!
   */
  private drawAdditiveParticlesAndRings(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Shockwave rings
    for (const r of this.rings) {
      if (!r.active) continue;
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2 + alpha * 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Glowing radial particles & directional streak sparks
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      const tex = this.getGlowSprite(p.color);
      const gs = p.glowSize * (0.45 + alpha * 0.65);

      ctx.globalAlpha = alpha * 0.85;
      ctx.drawImage(tex, p.x - gs / 2, p.y - gs / 2, gs, gs);

      if (p.spark) {
        const ang = Math.atan2(p.vy, p.vx);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-p.size * 1.4, -p.size * 0.28, p.size * 2.8, p.size * 0.56);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawPopups(ctx: CanvasRenderingContext2D): void {
    for (const pop of this.popups) {
      if (!pop.active) continue;
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(14 * pop.scale)}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(6, 9, 19, 0.92)';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  private darkenHex(hex: string, factor: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return hex;
    const r = Math.round(parseInt(clean.slice(0, 2), 16) * factor);
    const g = Math.round(parseInt(clean.slice(2, 4), 16) * factor);
    const b = Math.round(parseInt(clean.slice(4, 6), 16) * factor);
    return `rgb(${r}, ${g}, ${b})`;
  }
}
