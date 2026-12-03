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
  gapForDifficulty,
  lerp,
  mulberry32,
  nextGapCenter,
  PLAY_BOTTOM,
  PLAY_TOP,
  randomRange,
  rectsIntersect,
  sectorAt,
  speedForViewport,
  WORLD_HEIGHT,
} from './utils';

const BEST_KEY = 'aeroshift-best';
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

  private score = 0;
  private best = 0;
  private distance = 0;
  private shardCount = 0;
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
    this.random = mulberry32((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
    this.obstacles = [];
    this.pickups = [];
    this.particles = [];
    this.score = 0;
    this.distance = 0;
    this.shardCount = 0;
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
    this.status = 'menu';
    this.input.clear();
    this.thrust = false;
    this.engaged = false;
    this.obstacles = [];
    this.pickups = [];
    this.particles = [];
    this.score = 0;
    this.distance = 0;
    this.shardCount = 0;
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
      if (this.particles.length > 0 || this.shake > 0 || this.flash > 0) this.needsRender = true;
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
    this.score += speed * dt * 0.1 * (this.overdrive > 0 ? 2 : 1);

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
      this.showToast(nextSector.name);
      this.flash = 0.3;
    }

    const acceleration = this.thrust ? -1250 : 780;
    this.player.vy = clamp(this.player.vy + acceleration * dt, -410, 440);
    this.player.y += this.player.vy * dt;
    this.player.angle = lerp(this.player.angle, clamp(this.player.vy / 700, -0.42, 0.5), 0.14);
    this.player.x = this.playerX();

    this.spawnRemaining -= speed * dt;
    if (this.spawnRemaining <= 0) this.spawnGate();

    for (const obstacle of this.obstacles) {
      obstacle.x -= speed * dt;
      if (obstacle.kind === 'gate') {
        obstacle.gapY = obstacle.baseGapY +
          Math.sin(this.time * obstacle.moveSpeed + obstacle.phase) * obstacle.moveAmplitude;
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
        this.combo = Math.min(8, this.combo + 1);
        this.score += obstacle.kind === 'gate' ? 30 * this.combo : 75;
        this.energy = Math.min(100, this.energy + 4);
        this.audio.play('gate');
        if (this.combo === 4 || this.combo === 8) this.showToast(`FLOW ×${this.combo}`);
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
        this.player.y = clamp(this.player.y, PLAY_TOP + 18, PLAY_BOTTOM - 18);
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
    this.newBest = Math.floor(this.score) > this.best;
    if (this.newBest) {
      this.best = Math.floor(this.score);
      try {
        window.localStorage.setItem(BEST_KEY, String(this.best));
      } catch {
        // A blocked storage API should never interrupt a run.
      }
    }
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
      this.score += 50 * (1 + this.combo * 0.1);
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
    this.score += 150;
    this.flash = 0.28;
    this.audio.playPower(power);
    this.burst(pickup.x, pickup.y, POWER_COLORS[power], this.reducedMotion ? 12 : 32, 250);
  }

  private spawnGate(): void {
    const difficulty = difficultyAt(this.distance);
    const speed = speedForViewport(this.width, difficulty);
    const gapHeight = gapForDifficulty(difficulty, this.width) + (this.gateCount < 2 ? 18 : 0);
    const gapY = this.gateCount === 0
      ? 360
      : nextGapCenter(this.previousGap, difficulty, this.random);
    const moving = difficulty > 0.4 && this.gateCount % 4 === 2;
    const gate: Gate = {
      id: this.nextEntityId++,
      kind: 'gate',
      x: this.width + 110,
      width: 72,
      gapY,
      baseGapY: gapY,
      gapHeight,
      moveAmplitude: moving ? lerp(12, 34, difficulty) : 0,
      moveSpeed: randomRange(this.random, 0.8, 1.2),
      phase: this.random() * Math.PI * 2,
      passed: false,
      dead: false,
    };
    this.obstacles.push(gate);

    const hasPower = this.gateCount > 0 && this.gateCount % 5 === 3;
    if (hasPower) {
      const power = POWER_SEQUENCE[Math.floor(this.gateCount / 5) % POWER_SEQUENCE.length];
      this.pickups.push({
        id: this.nextEntityId++,
        kind: power,
        x: gate.x + gate.width / 2,
        y: gapY,
        radius: 22,
        phase: this.random() * Math.PI * 2,
        dead: false,
      });
    } else {
      for (let index = 0; index < 5; index += 1) {
        this.pickups.push({
          id: this.nextEntityId++,
          kind: 'shard',
          x: gate.x - 92 + index * 46,
          y: gapY + Math.sin((index / 4) * Math.PI * 2) * Math.min(24, gapHeight * 0.08),
          radius: 9,
          phase: index * 0.65,
          dead: false,
        });
      }
    }

    const spacing = speed * randomRange(this.random, 1.72, 2.08) * (this.gateCount < 2 ? 1.1 : 1);
    if (this.gateCount >= 4 && this.gateCount % 3 === 1) {
      this.obstacles.push({
        id: this.nextEntityId++,
        kind: 'drone',
        x: gate.x + spacing * 0.52,
        y: clamp(gapY + randomRange(this.random, -130, 130), 150, 570),
        baseY: clamp(gapY + randomRange(this.random, -110, 110), 150, 570),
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

  private destroyObstacle(obstacle: Obstacle, awardScore = true): void {
    if (obstacle.dead) return;
    obstacle.dead = true;
    const y = obstacle.kind === 'gate' ? obstacle.gapY : obstacle.y;
    if (awardScore) this.score += 75;
    this.shake = Math.max(this.shake, this.reducedMotion ? 0 : 4);
    this.burst(obstacle.x, y, '#ff668d', this.reducedMotion ? 8 : 18, 220);
    this.burst(obstacle.x, y, '#68efff', this.reducedMotion ? 4 : 10, 170);
  }

  private emitTrail(intensity: number): void {
    const color = this.overdrive > 0 ? '#ffbd59' : '#59eaff';
    const count = this.reducedMotion ? 1 : Math.ceil(intensity);
    for (let index = 0; index < count; index += 1) {
      this.addParticle({
        x: this.player.x - 41,
        y: this.player.y + randomRange(this.random, -3, 7),
        vx: randomRange(this.random, -190, -90) * intensity,
        vy: randomRange(this.random, -22, 22),
        life: randomRange(this.random, 0.25, 0.52),
        size: randomRange(this.random, 2, 5) * intensity,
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
      const angle = this.random() * Math.PI * 2;
      const velocity = randomRange(this.random, speed * 0.25, speed);
      this.addParticle({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: randomRange(this.random, 0.35, 0.9),
        size: randomRange(this.random, 2, 6),
        color,
        drag: 1.5,
        gravity: 160,
        shape: this.random() > 0.55 ? 'diamond' : 'circle',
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
  }

  private render(): void {
    const ctx = this.context;
    const scale = this.pixelRatio * this.worldScale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, this.width, WORLD_HEIGHT);
    this.drawBackground();

    ctx.save();
    if (this.shake > 0 && !this.reducedMotion) {
      ctx.translate(randomRange(this.random, -this.shake, this.shake), randomRange(this.random, -this.shake, this.shake));
    }
    this.drawFlightCorridor();
    this.drawPickups();
    this.drawObstacles();
    this.drawParticles();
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
      ctx.fillStyle = parallax < 0.15 ? 'rgba(85, 201, 255, .12)' : 'rgba(118, 172, 255, .16)';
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
    ctx.save();
    ctx.translate(drone.x, drone.y);
    ctx.rotate(this.time * 0.7 + drone.phase);
    ctx.shadowColor = '#ff4f7f';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = '#ff6b92';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2;
      const x = Math.cos(angle) * drone.radius;
      const y = Math.sin(angle) * drone.radius;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.rotate(-this.time * 1.6);
    ctx.fillStyle = '#182038';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffdae4';
    ctx.beginPath();
    ctx.arc(0, 0, 5 + Math.sin(this.time * 5) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 112, 151, .5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 34 + Math.sin(this.time * 3) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawPickups(): void {
    const ctx = this.context;
    for (const pickup of this.pickups) {
      const bob = Math.sin(this.time * 3 + pickup.phase) * 4;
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
    ctx.save();
    ctx.translate(this.player.x, this.player.y);
    ctx.rotate(this.player.angle);
    if (this.invulnerable > 0 && this.overdrive <= 0) {
      ctx.globalAlpha = 0.72 + Math.sin(this.time * 22) * 0.2;
    }

    const flameLength = (this.thrust ? 42 : 25) + Math.sin(this.time * 32) * 7;
    const flame = ctx.createLinearGradient(-42 - flameLength, 0, -35, 0);
    flame.addColorStop(0, 'transparent');
    flame.addColorStop(0.55, `${accent}66`);
    flame.addColorStop(1, '#e9ffff');
    ctx.fillStyle = flame;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(-34, -5);
    ctx.lineTo(-42 - flameLength, 2);
    ctx.lineTo(-34, 9);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 15;
    ctx.fillStyle = '#172941';
    ctx.beginPath();
    ctx.moveTo(-28, 3);
    ctx.lineTo(-43, 20);
    ctx.lineTo(-4, 12);
    ctx.lineTo(24, 9);
    ctx.lineTo(13, 1);
    ctx.closePath();
    ctx.fill();

    const body = ctx.createLinearGradient(0, -20, 0, 17);
    body.addColorStop(0, '#d9f4ff');
    body.addColorStop(0.35, '#6e9cb7');
    body.addColorStop(0.55, '#233d5b');
    body.addColorStop(1, '#0d182d');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-42, 6);
    ctx.lineTo(-29, -8);
    ctx.lineTo(2, -15);
    ctx.lineTo(28, -10);
    ctx.lineTo(46, -1);
    ctx.lineTo(35, 9);
    ctx.lineTo(6, 15);
    ctx.lineTo(-29, 13);
    ctx.closePath();
    ctx.fill();

    const cockpit = ctx.createLinearGradient(0, -24, 0, -4);
    cockpit.addColorStop(0, '#9ff9ff');
    cockpit.addColorStop(0.35, '#2a93b5');
    cockpit.addColorStop(1, '#10253e');
    ctx.fillStyle = cockpit;
    ctx.beginPath();
    ctx.moveTo(-8, -14);
    ctx.lineTo(6, -25);
    ctx.lineTo(21, -21);
    ctx.lineTo(32, -9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(205, 253, 255, .65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(7, -23);
    ctx.lineTo(12, -11);
    ctx.stroke();

    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-34, 9);
    ctx.lineTo(5, 12);
    ctx.lineTo(34, 6);
    ctx.stroke();

    for (const x of [-22, 22]) {
      ctx.fillStyle = '#07111f';
      ctx.beginPath();
      ctx.ellipse(x, 14, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, 14, 8, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#efffff';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(39, -4);
    ctx.lineTo(47, -1);
    ctx.lineTo(38, 2);
    ctx.closePath();
    ctx.fill();

    if (this.shield) {
      ctx.rotate(-this.player.angle);
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = '#75f6ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#59f3ff';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.ellipse(0, 0, 62 + Math.sin(this.time * 4) * 2, 42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#59f3ff';
      ctx.fill();
      ctx.globalAlpha = 0.5;
      for (let index = 0; index < 6; index += 1) {
        const angle = this.time * 0.7 + (index / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, 55, angle, angle + 0.32);
        ctx.stroke();
      }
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
      x: this.player.x - 31,
      y: this.player.y - 11,
      width: 65,
      height: 23,
    };
  }

  private playerX(): number {
    return clamp(this.width * 0.2, 78, 240);
  }

  private menuPlayerX(): number {
    return this.cssWidth < 700 ? this.width * 0.68 : this.width * 0.73;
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
