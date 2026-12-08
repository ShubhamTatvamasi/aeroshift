import type { AeroShiftGame } from './engine';
import type { GameStatus, Obstacle, Pickup } from './types';
import { clamp } from './utils';

const FIXED_STEP = 1 / 60;

export interface AeroShiftTestDriver {
  freeze: () => void;
  collect: (kind: Pickup['kind']) => void;
  setCombo: (combo: number) => void;
  advance: (seconds: number) => void;
}

/** The private engine internals needed by the deterministic browser-test bridge. */
interface TestableEngine {
  animationFrame: number;
  needsRender: boolean;
  status: GameStatus;
  player: { x: number; y: number };
  combo: number;
  engaged: boolean;
  obstacles: Obstacle[];
  pickups: Pickup[];
  spawnRemaining: number;
  invulnerable: number;
  render: () => void;
  emitSnapshot: () => void;
  collectPickup: (pickup: Pickup) => void;
  update: (dt: number) => void;
}

/** Loaded only by Game.svelte on an explicit local E2E URL. */
export function createTestDriver(game: AeroShiftGame): AeroShiftTestDriver {
  const engine = game as unknown as TestableEngine;
  const renderFrame = () => {
    engine.needsRender = true;
    engine.render();
    engine.needsRender = false;
  };

  return {
    freeze: () => {
      cancelAnimationFrame(engine.animationFrame);
      engine.animationFrame = 0;
      renderFrame();
    },
    collect: (kind) => {
      if (engine.status !== 'playing') return;
      const pickup: Pickup = {
        id: -1,
        kind,
        x: engine.player.x,
        y: engine.player.y,
        radius: 0,
        phase: 0,
        dead: false,
      };
      engine.collectPickup(pickup);
      engine.emitSnapshot();
      renderFrame();
    },
    setCombo: (combo) => {
      if (engine.status !== 'playing') return;
      engine.combo = clamp(Math.floor(combo), 0, 8);
      engine.emitSnapshot();
    },
    advance: (seconds) => {
      if (engine.status !== 'playing') return;
      cancelAnimationFrame(engine.animationFrame);
      engine.animationFrame = 0;
      engine.engaged = true;
      engine.obstacles = [];
      engine.pickups = [];
      engine.spawnRemaining = Number.POSITIVE_INFINITY;
      engine.invulnerable = Number.POSITIVE_INFINITY;
      const steps = Math.max(0, Math.round(seconds / FIXED_STEP));
      for (let step = 0; step < steps && engine.status === 'playing'; step += 1) {
        engine.update(FIXED_STEP);
      }
      engine.emitSnapshot();
      renderFrame();
    },
  };
}
