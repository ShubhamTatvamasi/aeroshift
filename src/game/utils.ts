import type { Rect, SectorName } from './types';

export const WORLD_HEIGHT = 720;
export const PLAY_TOP = 52;
export const PLAY_BOTTOM = 682;
export const PILOT_HALF_HEIGHT = 35;
export const PICKUP_BOB = 4;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function randomRange(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

/** Deterministic PRNG: useful for repeatable runs and gameplay tests. */
export function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: Rect,
): boolean {
  const nearestX = clamp(cx, rect.x, rect.x + rect.width);
  const nearestY = clamp(cy, rect.y, rect.y + rect.height);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

export function circlesIntersect(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const radius = ar + br;
  return dx * dx + dy * dy < radius * radius;
}

export function difficultyAt(distance: number): number {
  return clamp(distance / 6000, 0, 1);
}

export function speedForViewport(worldWidth: number, difficulty: number): number {
  const base = clamp(worldWidth * 0.36, 220, 380);
  const increase = lerp(0, worldWidth < 600 ? 76 : 120, clamp(difficulty, 0, 1));
  return base + increase;
}

export function gapForDifficulty(difficulty: number, worldWidth: number): number {
  const smallScreenAllowance = worldWidth < 600 ? 12 : 0;
  return lerp(292, 218, clamp(difficulty, 0, 1)) + smallScreenAllowance;
}

export function nextGapCenter(
  previous: number,
  difficulty: number,
  random: () => number,
): number {
  const maxDelta = lerp(148, 194, clamp(difficulty, 0, 1));
  return clamp(previous + randomRange(random, -maxDelta, maxDelta), 174, 546);
}

/** A clean gate rewards deliberate centering without making the safe route narrower. */
export function isCleanGate(playerY: number, gapY: number, gapHeight: number): boolean {
  return Math.abs(playerY - gapY) <= Math.max(24, gapHeight * 0.16);
}

/** Keep even the outer bob of a moving cell trail inside the pilot-safe corridor. */
export function gapCenterBounds(
  gapHeight: number,
  moveAmplitude: number,
  hasCellTrail: boolean,
): { min: number; max: number } {
  const trailReach = hasCellTrail ? gapHeight * 0.32 : 0;
  // One extra unit avoids putting a strict collision comparison on a floating-point edge.
  const margin = moveAmplitude + trailReach + PICKUP_BOB + 1;
  return {
    min: PLAY_TOP + PILOT_HALF_HEIGHT + margin,
    max: PLAY_BOTTOM - PILOT_HALF_HEIGHT - margin,
  };
}

export function sectorAt(distance: number): { index: number; name: SectorName } {
  if (distance < 1200) return { index: 0, name: 'NEON HARBOR' };
  if (distance < 3200) return { index: 1, name: 'SOLAR FOUNDRY' };
  return { index: 2, name: 'ZENITH RING' };
}

export function formatScore(score: number): string {
  return Math.max(0, Math.floor(score)).toString().padStart(6, '0');
}

/** The UI must never round a partially charged EMP up to a ready-looking 100%. */
export function energyForDisplay(energy: number): number {
  return Math.floor(clamp(energy, 0, 100));
}
