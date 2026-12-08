import { AudioSystem } from './audio';
import { FlightInput } from './input';
import type {
  GameCallbacks,
  GameStatus,
  Gate,
  Obstacle,
  Particle,
  Pickup,
  PowerKind,
  Rect,
} from './types';
import {
  circleIntersectsRect,
  circlesIntersect,
  clamp,
  difficultyAt,
  energyForDisplay,
  formatScore,
  gapCenterBounds,
  gapForDifficulty,
  isCleanGate,
  lerp,
  mulberry32,
  nextGapCenter,
  PICKUP_BOB,
  PILOT_HALF_HEIGHT,
  PLAY_BOTTOM,
  PLAY_TOP,
  randomRange,
  rectsIntersect,
  sectorAt,
  speedForViewport,
  WORLD_HEIGHT,
} from './utils';

const BEST_KEY = 'aeroshift-courier-best';
const FIXED_STEP = 1 / 60;
const POWER_SEQUENCE: PowerKind[] = ['shield', 'chrono', 'overdrive'];
const POWER_COLORS: Record<PowerKind, string> = {
  shield: '#59f3ff',
  chrono: '#b58aff',
  overdrive: '#ffbd59',
};

interface Star {
  x: number;
  y: number;
  size: number;
  depth: number;
  phase: number;
}

interface Callout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const SECTORS = [
  { top: '#040713', bottom: '#101a38', glow: '#144a68', accent: '#59f3ff' },
  { top: '#0e0715', bottom: '#29132d', glow: '#743445', accent: '#ff9e7a' },
  { top: '#070515', bottom: '#15163d', glow: '#42308c', accent: '#b58aff' },
] as const;

export class AeroShiftGame {
  readonly audio: AudioSystem;

  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly callbacks: GameCallbacks;
  private readonly resizeObserver: ResizeObserver;
  private readonly motionQuery: MediaQueryList;
  private readonly stars: Star[];
  private readonly input = new FlightInput();

  private animationFrame = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private width = 1280;
  private cssWidth = 1280;
  private pixelRatio = 1;
  private worldScale = 1;
  private reducedMotion = false;
  private needsRender = true;
  private random = mulberry32(Date.now());
  private effectsRandom = mulberry32(Date.now() ^ 0x9e3779b9);
  private nextEntityId = 1;

  private status: GameStatus = 'menu';
  private time = 0;
  private scroll = 0;
  private snapshotClock = 0;
  private trailClock = 0;
  private shake = 0;
  private flash = 0;
  private thrust = false;
  private engaged = false;

  private player = { x: 220, y: 360, vy: 0, angle: 0 };
  private obstacles: Obstacle[] = [];
  private pickups: Pickup[] = [];
  private particles: Particle[] = [];
  private callouts: Callout[] = [];

  private score = 0;
  private best = 0;
  private distance = 0;
  private shardCount = 0;
  private cleanGates = 0;
  private energy = 0;
  private combo = 0;
  private newBest = false;
  private shield = false;
  private chrono = 0;
  private overdrive = 0;
  private invulnerable = 0;
  private pulseTime = 0;
  private toast = '';
  private toastTime = 0;
  private sectorIndex = 0;

  private spawnRemaining = 0;
  private previousGap = 360;
  private gateCount = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is not supported by this browser.');

    this.canvas = canvas;
    this.context = context;
    this.callbacks = callbacks;
    this.audio = new AudioSystem();
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.motionQuery.matches;
    this.best = this.readBest();
    this.stars = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.76,
      size: randomRange(Math.random, 0.5, 2.1),
      depth: randomRange(Math.random, 0.15, 1),
      phase: Math.random() * Math.PI * 2,
    }));

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.bindEvents();
    this.emitSnapshot();
    this.animationFrame = requestAnimationFrame((time) => this.frame(time));
  }

  get isMuted(): boolean {
    return this.audio.isMuted;
  }

  start(): void {
    this.commitBest();
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.random = mulberry32(seed);
    this.effectsRandom = mulberry32(seed ^ 0x9e3779b9);
    this.obstacles = [];
    this.pickups = [];
    this.particles = [];
    this.callouts = [];
    this.score = 0;
    this.distance = 0;
    this.shardCount = 0;
    this.cleanGates = 0;
    this.energy = 0;
    this.combo = 0;
    this.newBest = false;
    this.shield = false;
    this.chrono = 0;
    this.overdrive = 0;
    this.invulnerable = 0;
    this.pulseTime = 0;
    this.shake = 0;
    this.flash = 0;
    this.toast = '';
    this.toastTime = 0;
    this.sectorIndex = 0;
    this.previousGap = 360;
    this.gateCount = 0;
    this.spawnRemaining = 0;
    this.trailClock = 0;
    this.snapshotClock = 0;
    this.accumulator = 0;
    this.input.clear();
    this.thrust = false;
    this.audio.setThrust(false);
    this.engaged = false;
    this.needsRender = true;
    this.player = { x: this.playerX(), y: 360, vy: 0, angle: 0 };
    this.status = 'playing';
    this.spawnGate();
    this.audio.startRun();
    this.canvas.focus({ preventScroll: true });
    this.emitSnapshot();
  }

  goToMenu(): void {
    this.commitBest();
    this.status = 'menu';
    this.input.clear();
    this.thrust = false;
    this.engaged = false;
    this.obstacles = [];
    this.pickups = [];
    this.particles = [];
    this.callouts = [];
    this.score = 0;
    this.distance = 0;
    this.shardCount = 0;
    this.cleanGates = 0;
    this.energy = 0;
    this.combo = 0;
    this.newBest = false;
    this.shield = false;
    this.chrono = 0;
    this.overdrive = 0;
    this.invulnerable = 0;
    this.pulseTime = 0;
    this.shake = 0;
    this.flash = 0;
    this.toast = '';
    this.toastTime = 0;
    this.sectorIndex = 0;
    this.player.vy = 0;
    this.player.angle = 0;
    this.needsRender = true;
    this.audio.stopRun();
    this.emitSnapshot();
  }

  togglePause(): void {
    if (this.status === 'playing') {
      this.status = 'paused';
      this.clearInput();
      this.audio.pause();
    } else if (this.status === 'paused') {
      this.status = 'playing';
      this.lastFrame = performance.now();
      this.audio.resume();
      this.canvas.focus({ preventScroll: true });
    } else {
      return;
    }
    this.needsRender = true;
    this.emitSnapshot();
  }

  activatePulse(): void {
    if (this.status !== 'playing' || this.energy < 100 || this.pulseTime > 0) return;
    this.energy = 0;
    this.pulseTime = 0.68;
    this.invulnerable = Math.max(this.invulnerable, 0.9);
    this.shake = this.reducedMotion ? 0 : 7;
    this.flash = 0.35;
    this.showToast('EMP DISCHARGED');
    this.audio.play('pulse');
    this.burst(this.player.x, this.player.y, '#75f6ff', 24, 260);
    this.emitSnapshot();
  }

  destroy(): void {
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.audio.destroy();
  }

  /**
   * Deterministic E2E driver for the real simulation. Game.svelte only exposes
   * this on local test hosts; ordinary and deployed play never create it.
   */
  createTestDriver() {
    const renderFrame = () => {
      this.needsRender = true;
      this.render();
      this.needsRender = false;
    };
    return {
      freeze: () => {
        cancelAnimationFrame(this.animationFrame);
        this.animationFrame = 0;
        renderFrame();
      },
      collect: (kind: Pickup['kind']) => {
        if (this.status !== 'playing') return;
        const pickup: Pickup = {
          id: -1,
          kind,
          x: this.player.x,
          y: this.player.y,
          radius: 0,
          phase: 0,
          dead: false,
        };
        this.collectPickup(pickup);
        this.emitSnapshot();
        renderFrame();
      },
      setCombo: (combo: number) => {
        if (this.status !== 'playing') return;
        this.combo = clamp(Math.floor(combo), 0, 8);
        this.emitSnapshot();
      },
      advance: (seconds: number) => {
        if (this.status !== 'playing') return;
        cancelAnimationFrame(this.animationFrame);
        this.animationFrame = 0;
        this.engaged = true;
        this.obstacles = [];
        this.pickups = [];
        this.spawnRemaining = Number.POSITIVE_INFINITY;
        this.invulnerable = Number.POSITIVE_INFINITY;
        const steps = Math.max(0, Math.round(seconds / FIXED_STEP));
        for (let step = 0; step < steps && this.status === 'playing'; step += 1) {
          this.update(FIXED_STEP);
        }
        this.emitSnapshot();
        renderFrame();
      },
    };
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('lostpointercapture', this.onPointerUp);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.motionQuery.addEventListener('change', this.onMotionChange);
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('lostpointercapture', this.onPointerUp);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.motionQuery.removeEventListener('change', this.onMotionChange);
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (this.status !== 'playing' || event.button !== 0) return;
    event.preventDefault();
    this.input.pressPointer(event.pointerId);
    this.canvas.setPointerCapture(event.pointerId);
    this.syncThrust();
  };

  private onPointerUp = (event: PointerEvent): void => {
    this.input.releasePointer(event.pointerId);
    this.syncThrust();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    const isButton = target?.tagName === 'BUTTON' || target?.tagName === 'A';
    if (isButton && (event.code === 'Space' || event.code === 'Enter')) return;

    if (['Space', 'ArrowUp', 'KeyW'].includes(event.code)) {
      event.preventDefault();
      if (this.status === 'playing') {
        // Repeated keydown is idempotent and can restore a physically held key.
        this.input.pressKey(event.code);
        this.syncThrust();
      } else if (!event.repeat && (this.status === 'menu' || this.status === 'gameover')) {
        this.start();
        this.input.pressKey(event.code);
        this.syncThrust();
      } else if (!event.repeat && this.status === 'paused') this.togglePause();
    } else if (['KeyX', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
      event.preventDefault();
      if (!event.repeat) this.activatePulse();
    } else if (event.code === 'Escape' || event.code === 'KeyP') {
      event.preventDefault();
      if (!event.repeat) this.togglePause();
    } else if (event.code === 'Enter' && !event.repeat) {
      if (this.status === 'menu' || this.status === 'gameover') this.start();
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (['Space', 'ArrowUp', 'KeyW'].includes(event.code)) {
      this.input.releaseKey(event.code);
      this.syncThrust();
    }
  };

  private onBlur = (): void => {
    this.clearInput();
    if (this.status === 'playing') this.togglePause();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden && this.status === 'playing') this.togglePause();
  };

  private onMotionChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    if (event.matches) this.shake = 0;
    this.needsRender = true;
  };

  private syncThrust(): void {
    const active = this.status === 'playing' && this.input.isActive;
    if (active) this.engaged = true;
    if (this.thrust === active) return;
    this.thrust = active;
    this.audio.setThrust(active);
  }

  private clearInput(): void {
    this.input.clear();
    this.syncThrust();
  }

  private resize(): void {
    const bounds = this.canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, bounds.width);
    const cssHeight = Math.max(1, bounds.height);
    this.cssWidth = cssWidth;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.worldScale = cssHeight / WORLD_HEIGHT;
    this.width = cssWidth / this.worldScale;
    this.canvas.width = Math.round(cssWidth * this.pixelRatio);
    this.canvas.height = Math.round(cssHeight * this.pixelRatio);
    this.player.x = this.status === 'menu' ? this.menuPlayerX() : this.playerX();
    this.needsRender = true;
  }

  private frame(timestamp: number): void {
    const elapsed = this.lastFrame === 0 ? 0 : Math.min((timestamp - this.lastFrame) / 1000, 0.05);
    this.lastFrame = timestamp;

    if (this.status === 'playing') {
      this.needsRender = true;
      this.accumulator += elapsed;
      while (this.accumulator >= FIXED_STEP) {
        this.update(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        if (this.status !== 'playing') {
          this.accumulator = 0;
          break;
        }
      }
    } else if (this.status === 'menu') {
      if (!this.reducedMotion || this.particles.length > 0) this.needsRender = true;
      this.updateAmbient(elapsed);
    } else if (this.status === 'gameover') {
      if (this.particles.length > 0 || this.callouts.length > 0 || this.shake > 0 || this.flash > 0) {
        this.needsRender = true;
      }
      this.time += elapsed * 0.25;
      this.updateParticles(elapsed);
      this.shake = Math.max(0, this.shake - elapsed * 18);
      this.flash = Math.max(0, this.flash - elapsed);
    }

    if (this.needsRender) {
      this.render();
      this.needsRender = false;
    }
    this.animationFrame = requestAnimationFrame((time) => this.frame(time));
  }

  private updateAmbient(dt: number): void {
    this.player.x = this.menuPlayerX();
    if (this.reducedMotion) {
      this.player.y = this.cssWidth < 700 ? 440 : 382;
      this.player.angle = 0;
      this.updateParticles(dt);
      return;
    }

    this.time += dt;
    this.scroll += dt * 24;
    this.player.y = this.cssWidth < 700 ? 440 + Math.sin(this.time * 1.3) * 12 : 382 + Math.sin(this.time * 1.3) * 15;
    this.player.angle = Math.sin(this.time * 1.3) * 0.035;
    this.trailClock -= dt;
    if (this.trailClock <= 0) {
      this.trailClock = 0.045;
      this.emitTrail(0.55);
    }
    this.updateParticles(dt);
  }

  private update(dt: number): void {
    this.time += dt;
    if (!this.engaged) {
      this.scroll += dt * 20;
      this.player.y = 360 + Math.sin(this.time * 2) * 4;
      this.player.vy = 0;
      this.trailClock -= dt;
      if (this.trailClock <= 0) {
        this.trailClock = this.reducedMotion ? 0.1 : 0.04;
        this.emitTrail(0.65);
      }
      this.updateParticles(dt);
      this.snapshotClock -= dt;
      if (this.snapshotClock <= 0) {
        this.snapshotClock = 0.1;
        this.emitSnapshot();
      }
      return;
    }

    const difficulty = difficultyAt(this.distance);
    const baseSpeed = speedForViewport(this.width, difficulty);
    const worldFactor = (this.chrono > 0 ? 0.56 : 1) * (this.overdrive > 0 ? 1.16 : 1);
    const speed = baseSpeed * worldFactor;
    this.scroll += speed * dt;
    this.distance += speed * dt * 0.1;
    this.awardScore(speed * dt * 0.1);

    this.chrono = Math.max(0, this.chrono - dt);
    this.overdrive = Math.max(0, this.overdrive - dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.pulseTime = Math.max(0, this.pulseTime - dt);
    this.toastTime = Math.max(0, this.toastTime - dt);
    if (this.toastTime === 0) this.toast = '';
    this.shake = Math.max(0, this.shake - dt * 22);
    this.flash = Math.max(0, this.flash - dt * 1.8);

    const nextSector = sectorAt(this.distance);
    if (nextSector.index !== this.sectorIndex) {
      this.sectorIndex = nextSector.index;
      this.awardScore(500 * nextSector.index);
      this.addCallout('DISTRICT RELIT', '#ffcf78');
      this.showToast(`CHARGE DELIVERED // ${nextSector.name}`);
      this.flash = 0.42;
      this.audio.play('clean');
    }

    const acceleration = this.thrust ? -1250 : 780;
    this.player.vy = clamp(this.player.vy + acceleration * dt, -410, 440);
    this.player.y += this.player.vy * dt;
    this.player.angle = lerp(this.player.angle, clamp(this.player.vy / 1500, -0.18, 0.26), 0.12);
    this.player.x = this.playerX();

    this.spawnRemaining -= speed * dt;
    if (this.spawnRemaining <= 0) this.spawnGate();

    for (const obstacle of this.obstacles) {
      obstacle.x -= speed * dt;
      if (obstacle.kind === 'gate') {
        const previousGapY = obstacle.gapY;
        obstacle.gapY = obstacle.baseGapY +
          Math.sin(this.time * obstacle.moveSpeed + obstacle.phase) * obstacle.moveAmplitude;
        const gapDelta = obstacle.gapY - previousGapY;
        for (const pickup of this.pickups) {
          if (pickup.anchorId === obstacle.id) pickup.y += gapDelta;
        }
      } else {
        obstacle.y = obstacle.baseY + Math.sin(this.time * 2.1 + obstacle.phase) * 42;
      }
    }

    for (const pickup of this.pickups) {
      pickup.x -= speed * dt;
      if (this.overdrive > 0 && !pickup.dead) {
        const dx = this.player.x - pickup.x;
        const dy = this.player.y - pickup.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 260 && distance > 1) {
          const pull = (1 - distance / 260) * 720 * dt;
          pickup.x += (dx / distance) * pull;
          pickup.y += (dy / distance) * pull;
        }
      }
    }

    // Precision is sampled at the pylon center, then awarded only after the
    // player clears its trailing edge. A late correction cannot fake a clean run.
    for (const obstacle of this.obstacles) {
      if (
        obstacle.kind === 'gate'
        && !obstacle.centerChecked
        && obstacle.x + obstacle.width / 2 < this.player.x
      ) {
        obstacle.centerChecked = true;
        obstacle.clean = isCleanGate(this.player.y, obstacle.gapY, obstacle.gapHeight);
      }
    }

    if (this.pulseTime > 0) {
      const progress = 1 - this.pulseTime / 0.68;
      const radius = progress * Math.max(540, this.width * 0.8);
      for (const obstacle of this.obstacles) {
        if (!obstacle.dead && obstacle.x > this.player.x - 70 && obstacle.x < this.player.x + radius) {
          this.destroyObstacle(obstacle);
        }
      }
    }

    this.checkCollisions();
    if (this.status !== 'playing') return;

    for (const obstacle of this.obstacles) {
      const edge = obstacle.kind === 'gate' ? obstacle.x + obstacle.width : obstacle.x + obstacle.radius;
      if (!obstacle.passed && edge < this.player.x && !obstacle.dead) {
        obstacle.passed = true;
        if (obstacle.kind === 'gate') {
          const clean = obstacle.clean;
          this.combo = clean ? Math.min(8, this.combo + 1) : 0;
          this.awardScore(clean ? 40 * Math.max(1, this.combo) : 20);
          this.energy = Math.min(100, this.energy + (clean ? 6 : 3));
          if (clean) {
            this.cleanGates += 1;
            const label = this.combo > 1 ? `CLEAN ×${this.combo}` : 'CLEAN LINE';
            this.addCallout(label, '#8cffff');
            this.audio.play('clean');
            if (this.combo === 4 || this.combo === 8) this.showToast(`FLOW ×${this.combo}`);
          } else {
            this.audio.play('gate');
          }
        } else {
          this.awardScore(75);
          this.energy = Math.min(100, this.energy + 3);
          this.audio.play('gate');
        }
      }
    }

    this.obstacles = this.obstacles.filter((obstacle) => !obstacle.dead && obstacle.x > -180);
    this.pickups = this.pickups.filter((pickup) => !pickup.dead && pickup.x > -80);

    this.trailClock -= dt;
    if (this.trailClock <= 0) {
      this.trailClock = this.reducedMotion ? 0.09 : 0.025;
      this.emitTrail(this.overdrive > 0 ? 1.6 : 1);
    }
    this.updateParticles(dt);

    this.snapshotClock -= dt;
    if (this.snapshotClock <= 0) {
      this.snapshotClock = 0.08;
      this.emitSnapshot();
    }
  }

  private checkCollisions(): void {
    const hitbox = this.playerHitbox();
    const topHit = hitbox.y < PLAY_TOP;
    const bottomHit = hitbox.y + hitbox.height > PLAY_BOTTOM;
    if (topHit || bottomHit) {
      if (this.shield || this.invulnerable > 0 || this.overdrive > 0) {
        this.player.y = clamp(
          this.player.y,
          PLAY_TOP + PILOT_HALF_HEIGHT + 3,
          PLAY_BOTTOM - PILOT_HALF_HEIGHT - 3,
        );
        this.player.vy = topHit ? 90 : -90;
        if (this.invulnerable <= 0 && this.overdrive <= 0) this.takeHit();
      } else {
        this.takeHit();
      }
      if (this.status !== 'playing') return;
    }

    for (const obstacle of this.obstacles) {
      if (obstacle.dead) continue;
      let hit = false;
      if (obstacle.kind === 'gate') {
        const topHeight = obstacle.gapY - obstacle.gapHeight / 2;
        const bottomY = obstacle.gapY + obstacle.gapHeight / 2;
        hit = rectsIntersect(hitbox, {
          x: obstacle.x + 5,
          y: 0,
          width: obstacle.width - 10,
          height: Math.max(0, topHeight),
        }) || rectsIntersect(hitbox, {
          x: obstacle.x + 5,
          y: bottomY,
          width: obstacle.width - 10,
          height: WORLD_HEIGHT - bottomY,
        });
      } else {
        hit = circleIntersectsRect(
          obstacle.x,
          obstacle.y,
          obstacle.radius * 0.76,
          hitbox,
        );
      }

      if (hit) {
        this.takeHit(obstacle);
        if (this.status !== 'playing') return;
      }
    }

    for (const pickup of this.pickups) {
      if (pickup.dead) continue;
      if (circlesIntersect(this.player.x, this.player.y, 24, pickup.x, pickup.y, pickup.radius + 5)) {
        this.collectPickup(pickup);
      }
    }
  }

  private takeHit(obstacle?: Obstacle): void {
    if (this.overdrive > 0) {
      if (obstacle) this.destroyObstacle(obstacle);
      return;
    }

    if (this.invulnerable > 0) return;

    if (this.shield) {
      this.shield = false;
      this.invulnerable = 1.25;
      this.combo = 0;
      if (obstacle) this.destroyObstacle(obstacle, false);
      this.showToast('AEGIS CONSUMED');
      this.audio.play('shield');
      this.burst(this.player.x, this.player.y, '#59f3ff', 28, 250);
      this.shake = this.reducedMotion ? 0 : 9;
      this.emitSnapshot();
      return;
    }

    this.crash();
  }

  private crash(): void {
    if (this.status !== 'playing') return;
    this.status = 'gameover';
    this.clearInput();
    this.combo = 0;
    this.newBest = this.commitBest();
    this.audio.play('hit');
    this.audio.stopRun();
    this.shake = this.reducedMotion ? 0 : 16;
    this.flash = 0.8;
    this.burst(this.player.x, this.player.y, '#ff557f', 54, 390);
    this.burst(this.player.x, this.player.y, '#73efff', 24, 280);
    this.emitSnapshot();
  }

  private collectPickup(pickup: Pickup): void {
    pickup.dead = true;
    if (pickup.kind === 'shard') {
      this.shardCount += 1;
      this.energy = Math.min(100, this.energy + 12.5);
      this.awardScore(50 * (1 + this.combo * 0.1));
      this.audio.play('collect');
      this.burst(pickup.x, pickup.y, '#73f7ff', this.reducedMotion ? 3 : 7, 120);
      return;
    }

    const power = pickup.kind;
    if (power === 'shield') {
      this.shield = true;
      this.showToast('AEGIS SHIELD ONLINE');
    } else if (power === 'chrono') {
      this.chrono = 6;
      this.showToast('CHRONO FIELD · 6S');
    } else {
      this.overdrive = 5;
      this.invulnerable = Math.max(this.invulnerable, 5);
      this.showToast('OVERDRIVE · 5S');
    }
    this.energy = Math.min(100, this.energy + 25);
    this.awardScore(150);
    this.flash = 0.28;
    this.audio.playPower(power);
    this.burst(pickup.x, pickup.y, POWER_COLORS[power], this.reducedMotion ? 12 : 32, 250);
  }

  private spawnGate(): void {
    const difficulty = difficultyAt(this.distance);
    const speed = speedForViewport(this.width, difficulty);
    const gapHeight = gapForDifficulty(difficulty, this.width) + (this.gateCount < 2 ? 18 : 0);
    const requestedGapY = this.gateCount === 0
      ? 360
      : nextGapCenter(this.previousGap, difficulty, this.random);
    const moving = difficulty > 0.4 && this.gateCount % 4 === 2;
    const moveAmplitude = moving ? lerp(12, 34, difficulty) : 0;
    const hasPower = this.gateCount > 0 && this.gateCount % 5 === 3;
    const bounds = gapCenterBounds(gapHeight, moveAmplitude, !hasPower);
    const gapY = clamp(requestedGapY, bounds.min, bounds.max);
    const gate: Gate = {
      id: this.nextEntityId++,
      kind: 'gate',
      x: this.width + 110,
      width: 72,
      gapY,
      baseGapY: gapY,
      gapHeight,
      moveAmplitude,
      moveSpeed: randomRange(this.random, 0.8, 1.2),
      phase: this.random() * Math.PI * 2,
      centerChecked: false,
      clean: false,
      passed: false,
      dead: false,
    };
    this.obstacles.push(gate);

    if (hasPower) {
      const power = POWER_SEQUENCE[Math.floor(this.gateCount / 5) % POWER_SEQUENCE.length];
      this.pickups.push({
        id: this.nextEntityId++,
        kind: power,
        anchorId: gate.id,
        x: gate.x + gate.width / 2,
        y: gapY,
        radius: 22,
        phase: this.random() * Math.PI * 2,
        dead: false,
      });
    } else {
      // Later cell trails arc away from the clean line: take the safer gate,
      // or leave center to charge the EMP faster, then recover before the pylons.
      const routeOffset = this.gateCount < 2
        ? 0
        : randomRange(this.random, -gapHeight * 0.2, gapHeight * 0.2);
      const arcHeight = Math.min(42, gapHeight * 0.12);
      for (let index = 0; index < 5; index += 1) {
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'shard',
          anchorId: gate.id,
          x: gate.x - 92 + index * 46,
          y: gapY + routeOffset + Math.sin((index / 4) * Math.PI * 2) * arcHeight,
          radius: 9,
          phase: index * 0.65,
          dead: false,
        });
      }
    }

    const spacing = speed * randomRange(this.random, 1.72, 2.08) * (this.gateCount < 2 ? 1.1 : 1);
    if (this.gateCount >= 4 && this.gateCount % 3 === 1) {
      const droneY = clamp(gapY + randomRange(this.random, -130, 130), 150, 570);
      this.obstacles.push({
        id: this.nextEntityId++,
        kind: 'drone',
        x: gate.x + spacing * 0.52,
        y: droneY,
        baseY: droneY,
        radius: 27,
        phase: this.random() * Math.PI * 2,
        passed: false,
        dead: false,
      });
    }

    this.previousGap = gapY;
    this.gateCount += 1;
    this.spawnRemaining = spacing;
  }

  private awardScore(basePoints: number): void {
    this.score += basePoints * (this.overdrive > 0 ? 2 : 1);
  }

  private destroyObstacle(obstacle: Obstacle, awardScore = true): void {
    if (obstacle.dead) return;
    obstacle.dead = true;
    const y = obstacle.kind === 'gate' ? obstacle.gapY : obstacle.y;
    if (awardScore) this.awardScore(75);
    this.shake = Math.max(this.shake, this.reducedMotion ? 0 : 4);
    this.burst(obstacle.x, y, '#ff668d', this.reducedMotion ? 8 : 18, 220);
    this.burst(obstacle.x, y, '#68efff', this.reducedMotion ? 4 : 10, 170);
  }

  private emitTrail(intensity: number): void {
    const color = this.overdrive > 0 ? '#ffbd59' : '#59eaff';
    const count = this.reducedMotion ? 1 : Math.ceil(intensity);
    for (let index = 0; index < count; index += 1) {
      this.addParticle({
        x: this.player.x - 15 + randomRange(this.effectsRandom, -6, 4),
        y: this.player.y + 19,
        vx: randomRange(this.effectsRandom, -85, -30) * intensity,
        vy: randomRange(this.effectsRandom, this.thrust ? 130 : 35, this.thrust ? 240 : 90),
        life: randomRange(this.effectsRandom, 0.18, 0.4),
        size: randomRange(this.effectsRandom, 1.5, 4) * intensity,
        color,
        drag: 1.8,
        gravity: 0,
        shape: 'line',
      });
    }
  }

  private burst(x: number, y: number, color: string, count: number, speed: number): void {
    const actualCount = this.reducedMotion ? Math.ceil(count * 0.35) : count;
    for (let index = 0; index < actualCount; index += 1) {
      const angle = this.effectsRandom() * Math.PI * 2;
      const velocity = randomRange(this.effectsRandom, speed * 0.25, speed);
      this.addParticle({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: randomRange(this.effectsRandom, 0.35, 0.9),
        size: randomRange(this.effectsRandom, 2, 6),
        color,
        drag: 1.5,
        gravity: 160,
        shape: this.effectsRandom() > 0.55 ? 'diamond' : 'circle',
      });
    }
  }

  private addParticle(options: Omit<Particle, 'maxLife'>): void {
    const limit = this.reducedMotion ? 130 : 420;
    if (this.particles.length >= limit) return;
    this.particles.push({ ...options, maxLife: options.life });
  }

  private updateParticles(dt: number): void {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.life -= dt;
      if (particle.life <= 0) {
        this.particles.splice(index, 1);
        continue;
      }
      const drag = Math.exp(-particle.drag * dt);
      particle.vx *= drag;
      particle.vy = particle.vy * drag + particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
    for (let index = this.callouts.length - 1; index >= 0; index -= 1) {
      const callout = this.callouts[index];
      callout.life -= dt;
      if (callout.life <= 0) {
        this.callouts.splice(index, 1);
        continue;
      }
      if (!this.reducedMotion) callout.y -= 28 * dt;
    }
  }

  private addCallout(text: string, color: string): void {
    if (this.callouts.length >= 8) this.callouts.shift();
    this.callouts.push({
      x: this.player.x + 48,
      y: this.player.y - 54,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  private render(): void {
    const ctx = this.context;
    const scale = this.pixelRatio * this.worldScale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, this.width, WORLD_HEIGHT);
    this.drawBackground();

    ctx.save();
    if (this.shake > 0 && !this.reducedMotion) {
      ctx.translate(
        randomRange(this.effectsRandom, -this.shake, this.shake),
        randomRange(this.effectsRandom, -this.shake, this.shake),
      );
    }
    this.drawFlightCorridor();
    this.drawPickups();
    this.drawObstacles();
    this.drawParticles();
    this.drawCallouts();
    if (this.status !== 'gameover' || this.flash > 0.55) this.drawPlayer();
    this.drawPulse();
    ctx.restore();

    if (this.chrono > 0) {
      ctx.fillStyle = `rgba(110, 78, 210, ${0.035 + Math.sin(this.time * 3) * 0.012})`;
      ctx.fillRect(0, 0, this.width, WORLD_HEIGHT);
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(160, 244, 255, ${this.flash * 0.2})`;
      ctx.fillRect(0, 0, this.width, WORLD_HEIGHT);
    }
  }

  private drawBackground(): void {
    const ctx = this.context;
    const sector = SECTORS[this.sectorIndex] ?? SECTORS[0];
    const gradient = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    gradient.addColorStop(0, sector.top);
    gradient.addColorStop(0.62, sector.bottom);
    gradient.addColorStop(1, '#050713');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.width, WORLD_HEIGHT);

    const glow = ctx.createRadialGradient(
      this.width * 0.74, 310, 10,
      this.width * 0.74, 310, Math.max(300, this.width * 0.5),
    );
    glow.addColorStop(0, `${sector.glow}55`);
    glow.addColorStop(0.55, `${sector.glow}18`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, this.width, WORLD_HEIGHT);

    this.drawMoon(sector.accent);

    for (const star of this.stars) {
      const travel = this.scroll * star.depth * 0.08;
      const x = this.mod(star.x * (this.width + 100) - travel, this.width + 100) - 50;
      const y = star.y * WORLD_HEIGHT;
      const alpha = 0.25 + (Math.sin(this.time * 1.6 + star.phase) + 1) * 0.2;
      ctx.fillStyle = `rgba(196, 236, 255, ${alpha})`;
      ctx.fillRect(x, y, star.size, star.size);
    }

    this.drawCity(0.1, 574, '#0a1026', 0.62, 103);
    this.drawCity(0.22, 638, '#0b1229', 0.9, 79);
    this.drawGrid(sector.accent);

    if (this.status === 'playing' && !this.reducedMotion) {
      ctx.lineWidth = 1;
      for (let index = 0; index < 16; index += 1) {
        const x = this.mod(index * 193 - this.scroll * 1.3, this.width + 260) - 130;
        const y = 82 + this.mod(index * 83, 510);
        const length = 24 + (index % 4) * 13 + difficultyAt(this.distance) * 35;
        ctx.strokeStyle = `rgba(119, 229, 255, ${0.045 + (index % 3) * 0.025})`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - length, y);
        ctx.stroke();
      }
    }
  }

  private drawMoon(accent: string): void {
    const ctx = this.context;
    const x = this.width * (this.cssWidth < 700 ? 0.82 : 0.76);
    const y = 188;
    const radius = this.cssWidth < 700 ? 78 : 122;
    ctx.save();
    ctx.globalAlpha = 0.34;
    const gradient = ctx.createRadialGradient(x - radius * 0.25, y - radius * 0.3, 2, x, y, radius);
    gradient.addColorStop(0, `${accent}55`);
    gradient.addColorStop(0.72, `${accent}12`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${accent}32`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 1.35, radius * 0.25, -0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawCity(
    parallax: number,
    baseline: number,
    color: string,
    alpha: number,
    spacing: number,
  ): void {
    const ctx = this.context;
    ctx.save();
    ctx.globalAlpha = alpha;
    const offset = this.scroll * parallax;
    const count = Math.ceil(this.width / spacing) + 4;
    for (let index = -2; index < count; index += 1) {
      const worldIndex = Math.floor(offset / spacing) + index;
      const x = index * spacing - this.mod(offset, spacing);
      const noise = this.noise(worldIndex * 1.73 + parallax * 100);
      const width = spacing * (0.5 + this.noise(worldIndex * 2.1) * 0.38);
      const height = 58 + noise * (baseline === 574 ? 168 : 116);
      const top = baseline - height;
      ctx.fillStyle = color;
      ctx.fillRect(x, top, width, height);
      if (noise > 0.72) {
        ctx.fillRect(x + width * 0.42, top - 24, width * 0.13, 24);
        ctx.strokeStyle = 'rgba(99, 208, 255, .18)';
        ctx.beginPath();
        ctx.moveTo(x + width * 0.49, top - 24);
        ctx.lineTo(x + width * 0.49, top - 43);
        ctx.stroke();
      }
      const recovery = clamp(this.shardCount / 55 + this.cleanGates / 90 + this.sectorIndex * 0.55, 0, 1);
      const windowAlpha = parallax < 0.15 ? 0.1 + recovery * 0.16 : 0.14 + recovery * 0.3;
      ctx.fillStyle = this.sectorIndex === 1
        ? `rgba(255, 202, 137, ${windowAlpha})`
        : `rgba(114, 220, 255, ${windowAlpha})`;
      const rows = Math.floor(height / 25);
      for (let row = 1; row < rows; row += 1) {
        if (this.noise(worldIndex * 11 + row * 3.7) > 0.52) {
          ctx.fillRect(x + 8, top + row * 22, Math.max(3, width - 16), 2);
        }
      }
      ctx.fillStyle = 'rgba(85, 225, 255, .16)';
      ctx.fillRect(x, top, width, 1);
    }
    ctx.restore();
  }

  private drawGrid(accent: string): void {
    const ctx = this.context;
    ctx.save();
    ctx.strokeStyle = `${accent}13`;
    ctx.lineWidth = 1;
    for (let index = 0; index < 7; index += 1) {
      const y = 574 + index * index * 3.7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    const spacing = 100;
    const offset = this.mod(this.scroll * 0.3, spacing);
    for (let x = -this.width; x < this.width * 2; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(this.width * 0.52 + (x - offset) * 0.12, 574);
      ctx.lineTo(x - offset, WORLD_HEIGHT);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFlightCorridor(): void {
    if (this.status === 'menu') return;
    const ctx = this.context;
    const color = this.sectorIndex === 1 ? '#ff9e7a' : '#59eaff';
    ctx.save();
    for (const y of [PLAY_TOP, PLAY_BOTTOM]) {
      const gradient = ctx.createLinearGradient(0, y, this.width, y);
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(0.18, `${color}55`);
      gradient.addColorStop(0.8, `${color}55`);
      gradient.addColorStop(1, 'transparent');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
      ctx.fillStyle = `${color}42`;
      const dashOffset = this.mod(this.scroll * 0.5, 64);
      for (let x = -dashOffset; x < this.width; x += 64) {
        ctx.fillRect(x, y - 1, 22, 2);
      }
    }
    ctx.restore();
  }

  private drawObstacles(): void {
    for (const obstacle of this.obstacles) {
      if (obstacle.kind === 'gate') this.drawGate(obstacle);
      else this.drawDrone(obstacle);
    }
  }

  private drawGate(gate: Gate): void {
    const ctx = this.context;
    const topHeight = gate.gapY - gate.gapHeight / 2;
    const bottomY = gate.gapY + gate.gapHeight / 2;
    const color = '#ff4f7f';
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;

    const bodyGradient = ctx.createLinearGradient(gate.x, 0, gate.x + gate.width, 0);
    bodyGradient.addColorStop(0, '#11162c');
    bodyGradient.addColorStop(0.5, '#27304a');
    bodyGradient.addColorStop(1, '#0b1024');
    ctx.fillStyle = bodyGradient;

    ctx.beginPath();
    ctx.moveTo(gate.x, 0);
    ctx.lineTo(gate.x + gate.width, 0);
    ctx.lineTo(gate.x + gate.width, topHeight - 18);
    ctx.lineTo(gate.x + gate.width - 13, topHeight);
    ctx.lineTo(gate.x + 13, topHeight);
    ctx.lineTo(gate.x, topHeight - 18);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(gate.x + 13, bottomY);
    ctx.lineTo(gate.x + gate.width - 13, bottomY);
    ctx.lineTo(gate.x + gate.width, bottomY + 18);
    ctx.lineTo(gate.x + gate.width, WORLD_HEIGHT);
    ctx.lineTo(gate.x, WORLD_HEIGHT);
    ctx.lineTo(gate.x, bottomY + 18);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 16;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    for (const y of [topHeight, bottomY]) {
      ctx.beginPath();
      ctx.moveTo(gate.x + 12, y);
      ctx.lineTo(gate.x + gate.width - 12, y);
      ctx.stroke();
      ctx.fillStyle = '#ffd5e1';
      ctx.fillRect(gate.x + 29, y - 2, 14, 4);
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 91, 137, .28)';
    ctx.fillRect(gate.x + 9, 0, 2, Math.max(0, topHeight - 22));
    ctx.fillRect(gate.x + gate.width - 11, bottomY + 22, 2, WORLD_HEIGHT - bottomY);
    ctx.fillStyle = 'rgba(255, 255, 255, .07)';
    for (let y = 35; y < topHeight - 35; y += 52) ctx.fillRect(gate.x + 20, y, gate.width - 40, 5);
    for (let y = bottomY + 34; y < WORLD_HEIGHT; y += 52) ctx.fillRect(gate.x + 20, y, gate.width - 40, 5);

    // Cyan ticks mark the optional precision line; the whole opening remains
    // safe, but crossing near this line builds FLOW and a larger score award.
    ctx.shadowColor = '#59efff';
    ctx.shadowBlur = 9;
    ctx.strokeStyle = 'rgba(140, 255, 255, .72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gate.x + 7, gate.gapY);
    ctx.lineTo(gate.x + 24, gate.gapY);
    ctx.moveTo(gate.x + gate.width - 24, gate.gapY);
    ctx.lineTo(gate.x + gate.width - 7, gate.gapY);
    ctx.stroke();

    if (gate.moveAmplitude > 0) {
      ctx.fillStyle = '#ff9eb8';
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('↕', gate.x + gate.width / 2, topHeight - 14);
    }
    ctx.restore();
  }

  private drawDrone(drone: Extract<Obstacle, { kind: 'drone' }>): void {
    const ctx = this.context;
    const pulse = Math.sin(this.time * 5 + drone.phase);
    ctx.save();
    ctx.translate(drone.x, drone.y);
    ctx.rotate(Math.sin(this.time * 1.7 + drone.phase) * 0.08);

    // A security scanner points into the flight lane while the red eye and
    // paired rotors keep the hazard silhouette distinct from collectible cells.
    const scan = ctx.createLinearGradient(0, 8, 0, 68);
    scan.addColorStop(0, 'rgba(255, 79, 127, .16)');
    scan.addColorStop(1, 'transparent');
    ctx.fillStyle = scan;
    ctx.beginPath();
    ctx.moveTo(-9, 9);
    ctx.lineTo(-25, 68);
    ctx.lineTo(25, 68);
    ctx.lineTo(9, 9);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = '#ff4f7f';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#ff6b92';
    ctx.lineWidth = 2;
    for (const direction of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(direction * 25, -4, 13, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.ellipse(direction * 25, -4, 17 + pulse * 2, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const body = ctx.createLinearGradient(0, -18, 0, 18);
    body.addColorStop(0, '#536078');
    body.addColorStop(0.35, '#1d2942');
    body.addColorStop(1, '#090f22');
    ctx.fillStyle = body;
    ctx.strokeStyle = '#ff6b92';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-18, -10);
    ctx.lineTo(-8, -18);
    ctx.lineTo(10, -18);
    ctx.lineTo(20, -7);
    ctx.lineTo(15, 13);
    ctx.lineTo(0, 20);
    ctx.lineTo(-16, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#080d1c';
    ctx.beginPath();
    ctx.ellipse(2, -1, 12, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffdae4';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(4, -1, 4.5 + pulse * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff4f7f';
    ctx.fillRect(-7, 13, 14, 2);
    ctx.restore();
  }

  private drawPickups(): void {
    const ctx = this.context;
    for (const pickup of this.pickups) {
      const bob = Math.sin(this.time * 3 + pickup.phase) * PICKUP_BOB;
      if (pickup.kind === 'shard') {
        ctx.save();
        ctx.translate(pickup.x, pickup.y + bob);
        ctx.rotate(this.time * 1.8 + pickup.phase);
        ctx.shadowColor = '#59efff';
        ctx.shadowBlur = 15;
        ctx.fillStyle = '#b8fbff';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4adceb';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 10);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        this.drawPowerPickup(pickup, bob);
      }
    }
  }

  private drawPowerPickup(pickup: Pickup, bob: number): void {
    if (pickup.kind === 'shard') return;
    const ctx = this.context;
    const color = POWER_COLORS[pickup.kind];
    ctx.save();
    ctx.translate(pickup.x, pickup.y + bob);
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#0b1229dd';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, 29 + Math.sin(this.time * 4) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (pickup.kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(10, -6);
      ctx.lineTo(8, 5);
      ctx.quadraticCurveTo(5, 11, 0, 14);
      ctx.quadraticCurveTo(-5, 11, -8, 5);
      ctx.lineTo(-10, -6);
      ctx.closePath();
      ctx.stroke();
    } else if (pickup.kind === 'chrono') {
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 1);
      ctx.lineTo(6, 5);
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(3, -14);
      ctx.lineTo(-8, 2);
      ctx.lineTo(-1, 2);
      ctx.lineTo(-4, 14);
      ctx.lineTo(10, -4);
      ctx.lineTo(2, -4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPlayer(): void {
    const ctx = this.context;
    const accent = this.overdrive > 0 ? '#ffbd59' : '#5cf2ff';
    const hovering = this.status === 'menu' || !this.engaged;
    const legSwing = this.reducedMotion ? 0 : Math.sin(this.time * 7) * 1.5;
    ctx.save();
    ctx.translate(this.player.x, this.player.y);
    ctx.rotate(this.player.angle);
    if (this.status === 'menu') ctx.scale(1.16, 1.16);
    if (this.invulnerable > 0 && this.overdrive <= 0) {
      ctx.globalAlpha = 0.72 + Math.sin(this.time * 22) * 0.2;
    }

    // The scarf and downward flame make direction and thrust readable before
    // the player knows any of the courier fiction or HUD terminology.
    const scarfWave = this.reducedMotion ? 0 : Math.sin(this.time * 9) * 4;
    ctx.strokeStyle = '#ff839d';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.shadowColor = '#ff557f';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(-3, -15);
    ctx.quadraticCurveTo(-25, -22 + scarfWave, -48, -13 - scarfWave * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#ffc0ce';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, -16);
    ctx.quadraticCurveTo(-27, -20 + scarfWave, -46, -13 - scarfWave * 0.45);
    ctx.stroke();

    const flameLength = (this.thrust ? 45 : hovering ? 18 : 5)
      + (this.reducedMotion ? 0 : Math.sin(this.time * 34) * (this.thrust ? 6 : 1.5));
    const flame = ctx.createLinearGradient(0, 16, 0, 23 + flameLength);
    flame.addColorStop(0, '#f2ffff');
    flame.addColorStop(0.25, accent);
    flame.addColorStop(0.68, `${accent}77`);
    flame.addColorStop(1, 'transparent');
    ctx.fillStyle = flame;
    ctx.shadowColor = accent;
    ctx.shadowBlur = this.thrust ? 24 : 12;
    for (const x of [-20, -10]) {
      ctx.beginPath();
      ctx.moveTo(x - 4, 14);
      ctx.quadraticCurveTo(x - 5, 26, x + Math.sin(this.time * 28 + x) * 2, 23 + flameLength);
      ctx.quadraticCurveTo(x + 5, 26, x + 4, 14);
      ctx.closePath();
      ctx.fill();
    }
    if (this.thrust) {
      ctx.fillStyle = '#f4ffff';
      ctx.globalAlpha *= 0.82;
      for (const x of [-20, -10]) {
        ctx.beginPath();
        ctx.moveTo(x - 1.8, 16);
        ctx.lineTo(x, 34 + flameLength * 0.35);
        ctx.lineTo(x + 1.8, 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = this.invulnerable > 0 && this.overdrive <= 0
        ? 0.72 + Math.sin(this.time * 22) * 0.2
        : 1;
    }

    // Twin jetpack tanks, their brackets, and downward-facing nozzles.
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    const pack = ctx.createLinearGradient(-26, 0, -6, 0);
    pack.addColorStop(0, '#0a1428');
    pack.addColorStop(0.5, '#42647c');
    pack.addColorStop(1, '#162b43');
    ctx.fillStyle = pack;
    ctx.strokeStyle = '#77dceb';
    ctx.lineWidth = 1.2;
    for (const x of [-25, -15]) {
      ctx.beginPath();
      ctx.roundRect(x, -13, 10, 29, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(x + 2, 10, 6, 3);
      ctx.fillStyle = pack;
    }
    ctx.strokeStyle = '#99eff8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-15, -8);
    ctx.lineTo(-5, -8);
    ctx.moveTo(-15, 8);
    ctx.lineTo(-4, 8);
    ctx.stroke();

    // Trailing limbs use a compact, tucked flight pose rather than wheels or
    // a vehicle silhouette. The small motion keeps the pilot feeling alive.
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#172a43';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-1, 10);
    ctx.lineTo(-10, 23 + legSwing);
    ctx.lineTo(-23, 23 + legSwing);
    ctx.stroke();
    ctx.strokeStyle = '#7394aa';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, 13);
    ctx.lineTo(-11, 21 + legSwing);
    ctx.lineTo(-20, 21 + legSwing);
    ctx.stroke();
    ctx.fillStyle = '#091426';
    ctx.beginPath();
    ctx.roundRect(-29, 19 + legSwing, 11, 8, 3);
    ctx.fill();

    ctx.strokeStyle = '#294a65';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(7, 10);
    ctx.lineTo(12, 23 - legSwing);
    ctx.lineTo(2, 32 - legSwing);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(9, 14);
    ctx.lineTo(12, 22 - legSwing);
    ctx.stroke();
    ctx.fillStyle = '#0a1629';
    ctx.beginPath();
    ctx.roundRect(-5, 28 - legSwing, 12, 8, 3);
    ctx.fill();

    // Rear arm.
    ctx.strokeStyle = '#1b334e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-3, -7);
    ctx.lineTo(-13, 2);
    ctx.lineTo(-20, -3);
    ctx.stroke();
    ctx.fillStyle = '#c6f6ff';
    ctx.beginPath();
    ctx.arc(-20, -3, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Armored courier suit and luminous chest cell.
    const body = ctx.createLinearGradient(-8, -12, 13, 14);
    body.addColorStop(0, '#d9f6ff');
    body.addColorStop(0.35, '#769eb4');
    body.addColorStop(0.72, '#29475f');
    body.addColorStop(1, '#12253d');
    ctx.fillStyle = body;
    ctx.strokeStyle = '#a6edf5';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, -12);
    ctx.quadraticCurveTo(3, -16, 12, -8);
    ctx.lineTo(14, 7);
    ctx.lineTo(8, 15);
    ctx.lineTo(-4, 13);
    ctx.lineTo(-10, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0c1d32';
    ctx.fillRect(-4, 10, 14, 4);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(3, -7);
    ctx.lineTo(8, -2);
    ctx.lineTo(3, 4);
    ctx.lineTo(-2, -2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#efffff';
    ctx.beginPath();
    ctx.arc(3, -2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Forward arm and glove.
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#668da5';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(9, -7);
    ctx.lineTo(20, 0);
    ctx.lineTo(27, -6);
    ctx.stroke();
    ctx.strokeStyle = '#d0f5ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(11, -9);
    ctx.lineTo(20, -3);
    ctx.stroke();
    ctx.fillStyle = '#d9f8ff';
    ctx.beginPath();
    ctx.arc(27, -6, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Helmet: a bright shell, dark wraparound visor, and forward gaze.
    const helmet = ctx.createLinearGradient(-5, -36, 15, -12);
    helmet.addColorStop(0, '#f1fcff');
    helmet.addColorStop(0.5, '#8db2c5');
    helmet.addColorStop(1, '#2a465e');
    ctx.fillStyle = helmet;
    ctx.strokeStyle = '#d5f8ff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(4, -24, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const visor = ctx.createLinearGradient(2, -33, 16, -16);
    visor.addColorStop(0, '#4cd8eb');
    visor.addColorStop(0.35, '#173e5b');
    visor.addColorStop(1, '#071526');
    ctx.fillStyle = visor;
    ctx.beginPath();
    ctx.moveTo(3, -34);
    ctx.quadraticCurveTo(17, -33, 18, -24);
    ctx.quadraticCurveTo(17, -17, 8, -15);
    ctx.lineTo(4, -20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(8, -31);
    ctx.quadraticCurveTo(16, -29, 16, -23);
    ctx.stroke();
    ctx.fillStyle = '#efffff';
    ctx.beginPath();
    ctx.arc(14, -26, 1.8, 0, Math.PI * 2);
    ctx.fill();

    if (this.shield) {
      ctx.rotate(-this.player.angle);
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = '#75f6ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#59f3ff';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.ellipse(0, 0, 48 + Math.sin(this.time * 4) * 2, 56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#59f3ff';
      ctx.fill();
      ctx.globalAlpha = 0.5;
      for (let index = 0; index < 6; index += 1) {
        const angle = this.time * 0.7 + (index / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, 53, angle, angle + 0.32);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawCallouts(): void {
    const ctx = this.context;
    ctx.save();
    ctx.font = '500 12px "DM Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const callout of this.callouts) {
      const alpha = clamp(callout.life / callout.maxLife, 0, 1);
      ctx.globalAlpha = Math.min(1, alpha * 1.8);
      ctx.fillStyle = callout.color;
      ctx.shadowColor = callout.color;
      ctx.shadowBlur = 12;
      ctx.fillText(callout.text, callout.x, callout.y);
    }
    ctx.restore();
  }

  private drawParticles(): void {
    const ctx = this.context;
    ctx.save();
    for (const particle of this.particles) {
      const alpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.strokeStyle = particle.color;
      if (particle.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      } else if (particle.shape === 'line') {
        ctx.lineWidth = Math.max(1, particle.size * alpha);
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - particle.vx * 0.055, particle.y - particle.vy * 0.02);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(this.time * 4);
        const size = particle.size * alpha;
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawPulse(): void {
    if (this.pulseTime <= 0) return;
    const ctx = this.context;
    const progress = 1 - this.pulseTime / 0.68;
    const radius = progress * Math.max(540, this.width * 0.8);
    ctx.save();
    ctx.globalAlpha = (1 - progress) * 0.85;
    ctx.strokeStyle = '#a4fbff';
    ctx.shadowColor = '#59efff';
    ctx.shadowBlur = 24;
    ctx.lineWidth = 5 * (1 - progress) + 1;
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha *= 0.4;
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, radius * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private emitSnapshot(): void {
    this.callbacks.onSnapshot({
      status: this.status,
      score: Math.floor(this.score),
      best: Math.max(this.best, Math.floor(this.score)),
      distance: Math.floor(this.distance),
      shards: this.shardCount,
      cleanGates: this.cleanGates,
      energy: energyForDisplay(this.energy),
      combo: this.combo,
      shield: this.shield,
      chrono: this.chrono,
      overdrive: this.overdrive,
      sector: sectorAt(this.distance).name,
      sectorIndex: this.sectorIndex,
      toast: this.toast,
      newBest: this.newBest,
    });
  }

  private showToast(message: string): void {
    this.toast = message;
    this.toastTime = 2.2;
    this.snapshotClock = 0;
  }

  private playerHitbox(): Rect {
    return {
      x: this.player.x - 18,
      y: this.player.y - PILOT_HALF_HEIGHT,
      width: 42,
      height: PILOT_HALF_HEIGHT * 2,
    };
  }

  private playerX(): number {
    return clamp(this.width * 0.2, 78, 240);
  }

  private menuPlayerX(): number {
    return this.cssWidth < 700 ? this.width * 0.68 : this.width * 0.73;
  }

  private commitBest(): boolean {
    const finalScore = Math.floor(this.score);
    if (finalScore <= this.best) return false;
    this.best = finalScore;
    try {
      window.localStorage.setItem(BEST_KEY, String(this.best));
    } catch {
      // A blocked storage API should never interrupt a run.
    }
    return true;
  }

  private readBest(): number {
    try {
      const stored = Number(window.localStorage.getItem(BEST_KEY));
      return Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
    } catch {
      return 0;
    }
  }

  private mod(value: number, divisor: number): number {
    return ((value % divisor) + divisor) % divisor;
  }

  private noise(seed: number): number {
    const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return value - Math.floor(value);
  }
}

export { formatScore };
