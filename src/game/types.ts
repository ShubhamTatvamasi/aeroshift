export type GameStatus = 'menu' | 'playing' | 'paused' | 'gameover';
export type PowerKind = 'shield' | 'chrono' | 'overdrive';
export type SectorName = 'NEON HARBOR' | 'SOLAR FOUNDRY' | 'ZENITH RING';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WorldEntity {
  id: number;
  x: number;
  dead: boolean;
}

export interface Gate extends WorldEntity {
  kind: 'gate';
  width: number;
  gapY: number;
  baseGapY: number;
  gapHeight: number;
  moveAmplitude: number;
  moveSpeed: number;
  phase: number;
  centerChecked: boolean;
  clean: boolean;
  passed: boolean;
}

export interface Drone extends WorldEntity {
  kind: 'drone';
  y: number;
  baseY: number;
  radius: number;
  phase: number;
  passed: boolean;
}

export type Obstacle = Gate | Drone;

export interface Pickup extends WorldEntity {
  kind: 'shard' | PowerKind;
  anchorId?: number;
  y: number;
  radius: number;
  phase: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  drag: number;
  gravity: number;
  shape: 'circle' | 'line' | 'diamond';
}

export interface GameSnapshot {
  status: GameStatus;
  score: number;
  best: number;
  distance: number;
  shards: number;
  cleanGates: number;
  energy: number;
  combo: number;
  shield: boolean;
  chrono: number;
  overdrive: number;
  sector: SectorName;
  sectorIndex: number;
  toast: string;
  newBest: boolean;
}

export interface GameCallbacks {
  onSnapshot: (snapshot: GameSnapshot) => void;
}
