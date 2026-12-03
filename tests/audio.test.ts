import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioSystem } from '../src/game/audio';

interface AudioInternals {
  context: {
    state: string;
    currentTime: number;
  };
  musicBus: object;
  nextNoteTime: number;
  noteIndex: number;
  muted: boolean;
  musicTimer?: number;
  thrusting: boolean;
  engineFilter: {
    frequency: { setTargetAtTime: (value: number, now: number, smoothing: number) => void };
  };
  engineOscillators: Array<{
    frequency: { setTargetAtTime: (value: number, now: number, smoothing: number) => void };
  }>;
  engineBus: {
    gain: { setTargetAtTime: (value: number, now: number, smoothing: number) => void };
  };
  scheduleMusic: () => void;
  startMusic: () => void;
  tone: () => void;
}

function createInternals(audio: AudioSystem): AudioInternals {
  return audio as unknown as AudioInternals;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AudioSystem lifecycle', () => {
  it('rebases a stale music timeline instead of replaying every missed note', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => null },
      setInterval: vi.fn(),
      clearInterval: vi.fn(),
    });
    const audio = new AudioSystem();
    const internals = createInternals(audio);
    internals.context = { state: 'running', currentTime: 3600 };
    internals.musicBus = {};
    internals.nextNoteTime = 0;
    internals.noteIndex = 0;
    let scheduledNotes = 0;
    internals.tone = () => {
      scheduledNotes += 1;
    };

    internals.scheduleMusic();

    expect(scheduledNotes).toBeLessThanOrEqual(4);
    expect(internals.nextNoteTime).toBeGreaterThan(3600);
  });

  it('restores idle engine pitch when a run stops during thrust', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => null },
      setInterval: vi.fn(),
      clearInterval: vi.fn(),
    });
    const audio = new AudioSystem();
    const internals = createInternals(audio);
    const filter = vi.fn();
    const oscillator = vi.fn();
    internals.context = { state: 'running', currentTime: 10 };
    internals.musicBus = {};
    internals.thrusting = true;
    internals.engineFilter = { frequency: { setTargetAtTime: filter } };
    internals.engineOscillators = [{ frequency: { setTargetAtTime: oscillator } }];
    internals.engineBus = { gain: { setTargetAtTime: vi.fn() } };

    audio.stopRun();

    expect(filter).toHaveBeenCalledWith(480, 10, 0.07);
    expect(oscillator).toHaveBeenCalledWith(62, 10, 0.08);
    expect(internals.thrusting).toBe(false);
  });

  it('does not start a music timer while muted', () => {
    const setInterval = vi.fn();
    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'true' },
      setInterval,
      clearInterval: vi.fn(),
    });
    const audio = new AudioSystem();
    const internals = createInternals(audio);
    internals.context = { state: 'running', currentTime: 10 };

    internals.startMusic();

    expect(setInterval).not.toHaveBeenCalled();
    expect(internals.musicTimer).toBeUndefined();
  });
});
