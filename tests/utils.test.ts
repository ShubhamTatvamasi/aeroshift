import { describe, expect, it } from 'vitest';
import {
  circleIntersectsRect,
  circlesIntersect,
  clamp,
  difficultyAt,
  energyForDisplay,
  formatScore,
  gapForDifficulty,
  isCleanGate,
  mulberry32,
  nextGapCenter,
  rectsIntersect,
  sectorAt,
  speedForViewport,
} from '../src/game/utils';

describe('game math', () => {
  it('clamps values to an inclusive range', () => {
    expect(clamp(-4, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp(40, 0, 10)).toBe(10);
  });

  it('detects rectangle overlap but not touching edges', () => {
    const a = { x: 0, y: 0, width: 20, height: 20 };
    expect(rectsIntersect(a, { x: 10, y: 10, width: 20, height: 20 })).toBe(true);
    expect(rectsIntersect(a, { x: 20, y: 0, width: 20, height: 20 })).toBe(false);
  });

  it('detects circle and rectangle collisions', () => {
    const rect = { x: 20, y: 20, width: 40, height: 40 };
    expect(circleIntersectsRect(10, 40, 12, rect)).toBe(true);
    expect(circleIntersectsRect(0, 0, 8, rect)).toBe(false);
    expect(circlesIntersect(0, 0, 10, 15, 0, 6)).toBe(true);
    expect(circlesIntersect(0, 0, 10, 30, 0, 6)).toBe(false);
  });

  it('produces deterministic random sequences', () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    expect([first(), first(), first()]).toEqual([second(), second(), second()]);
  });
});

describe('difficulty and fair generation', () => {
  it('ramps difficulty without exceeding its cap', () => {
    expect(difficultyAt(0)).toBe(0);
    expect(difficultyAt(3000)).toBe(0.5);
    expect(difficultyAt(9000)).toBe(1);
  });

  it('keeps speed and gaps within playable limits', () => {
    for (const width of [360, 480, 900, 1440]) {
      expect(speedForViewport(width, 0)).toBeGreaterThanOrEqual(220);
      expect(speedForViewport(width, 1)).toBeLessThanOrEqual(500);
      expect(gapForDifficulty(1, width)).toBeGreaterThanOrEqual(218);
      expect(gapForDifficulty(0, width)).toBeLessThanOrEqual(305);
    }
  });

  it('constrains random gates to the flight corridor', () => {
    const random = mulberry32(7);
    let center = 360;
    for (let index = 0; index < 500; index += 1) {
      center = nextGapCenter(center, 1, random);
      expect(center).toBeGreaterThanOrEqual(174);
      expect(center).toBeLessThanOrEqual(546);
    }
  });

  it('scores clean gates only inside a readable center window', () => {
    expect(isCleanGate(360, 360, 280)).toBe(true);
    expect(isCleanGate(400, 360, 280)).toBe(true);
    expect(isCleanGate(410, 360, 280)).toBe(false);
    expect(isCleanGate(336, 360, 100)).toBe(true);
    expect(isCleanGate(330, 360, 100)).toBe(false);
  });

  it('changes sectors at the designed distances', () => {
    expect(sectorAt(0).index).toBe(0);
    expect(sectorAt(1200).index).toBe(1);
    expect(sectorAt(3200).index).toBe(2);
  });

  it('formats scores consistently for the HUD', () => {
    expect(formatScore(42.9)).toBe('000042');
    expect(formatScore(1234567)).toBe('1234567');
  });

  it('never presents partial EMP charge as ready', () => {
    expect(energyForDisplay(99.5)).toBe(99);
    expect(energyForDisplay(100)).toBe(100);
    expect(energyForDisplay(112)).toBe(100);
  });
});
