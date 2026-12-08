import type { PowerKind } from './types';

type SoundName = 'collect' | 'gate' | 'clean' | 'pulse' | 'hit' | 'shield' | 'start';

const STORAGE_KEY = 'aeroshift-muted';

/** Lightweight synthesized audio: no downloads, and only unlocked by a user gesture. */
export class AudioSystem {
  private context?: AudioContext;
  private master?: GainNode;
  private musicBus?: GainNode;
  private engineBus?: GainNode;
  private engineFilter?: BiquadFilterNode;
  private engineOscillators: OscillatorNode[] = [];
  private musicTimer?: number;
  private nextNoteTime = 0;
  private noteIndex = 0;
  private muted = false;
  private thrusting = false;
  private runActive = false;
  private paused = false;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(muted));
    } catch {
      // Storage can be unavailable in private browsing; sound still works.
    }

    if (muted) this.stopMusic();
    else if (this.runActive && !this.paused) this.startMusic();

    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.42, this.context.currentTime, 0.025);
    }
  }

  unlock(): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.context.destination);

      this.musicBus = this.context.createGain();
      this.musicBus.gain.value = 0.2;
      this.musicBus.connect(this.master);

      this.engineBus = this.context.createGain();
      this.engineBus.gain.value = 0;
      this.engineFilter = this.context.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 480;
      this.engineFilter.Q.value = 2;
      this.engineBus.connect(this.engineFilter);
      this.engineFilter.connect(this.master);
      this.createEngine();
    }

    if (this.context.state === 'suspended') {
      void this.context.resume();
    }
  }

  startRun(): void {
    this.unlock();
    this.runActive = true;
    this.paused = false;
    this.setThrust(false);
    if (!this.context || !this.engineBus || !this.musicBus) return;
    const now = this.context.currentTime;
    this.engineBus.gain.cancelScheduledValues(now);
    this.engineBus.gain.setTargetAtTime(0.12, now, 0.12);
    this.musicBus.gain.setTargetAtTime(0.2, now, 0.1);
    if (!this.muted) this.startMusic();
    this.play('start');
  }

  setThrust(active: boolean): void {
    if (this.thrusting === active) return;
    this.thrusting = active;
    if (!this.context || !this.engineFilter || this.engineOscillators.length === 0) return;
    const now = this.context.currentTime;
    this.engineFilter.frequency.setTargetAtTime(active ? 920 : 480, now, 0.07);
    this.engineOscillators[0].frequency.setTargetAtTime(active ? 92 : 62, now, 0.08);
  }

  pause(): void {
    this.paused = true;
    this.stopMusic();
    if (!this.context || !this.engineBus || !this.musicBus) return;
    const now = this.context.currentTime;
    this.engineBus.gain.setTargetAtTime(0, now, 0.06);
    this.musicBus.gain.setTargetAtTime(0.06, now, 0.1);
  }

  resume(): void {
    this.paused = false;
    this.unlock();
    if (this.runActive && !this.muted) this.startMusic();
    if (!this.context || !this.engineBus || !this.musicBus) return;
    const now = this.context.currentTime;
    this.engineBus.gain.setTargetAtTime(0.12, now, 0.08);
    this.musicBus.gain.setTargetAtTime(0.2, now, 0.1);
  }

  stopRun(): void {
    this.runActive = false;
    this.paused = false;
    this.stopMusic();
    this.setThrust(false);
    if (!this.context || !this.engineBus) return;
    this.engineBus.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
  }

  play(name: SoundName): void {
    if (!this.context || !this.master) return;
    switch (name) {
      case 'collect':
        this.tone(680, 0.09, 'sine', 0.1, 220);
        break;
      case 'gate':
        this.tone(240, 0.08, 'triangle', 0.055, 90);
        break;
      case 'clean':
        this.tone(520, 0.11, 'sine', 0.075, 150);
        this.tone(780, 0.14, 'triangle', 0.045, 120, 0.055);
        break;
      case 'pulse':
        this.tone(130, 0.45, 'sawtooth', 0.14, 760);
        this.tone(520, 0.32, 'sine', 0.1, -260, 0.04);
        break;
      case 'hit':
        this.noise(0.35, 0.19);
        this.tone(110, 0.5, 'sawtooth', 0.15, -75);
        break;
      case 'shield':
        this.tone(310, 0.25, 'sine', 0.13, 250);
        break;
      case 'start':
        this.tone(180, 0.24, 'sawtooth', 0.08, 280);
        this.tone(420, 0.22, 'sine', 0.09, 280, 0.12);
        break;
    }
  }

  playPower(power: PowerKind): void {
    if (!this.context) return;
    if (power === 'shield') {
      this.tone(330, 0.4, 'sine', 0.12, 160);
      this.tone(495, 0.35, 'sine', 0.09, 170, 0.08);
    } else if (power === 'chrono') {
      this.tone(720, 0.55, 'triangle', 0.12, -480);
      this.tone(540, 0.6, 'sine', 0.08, -320, 0.08);
    } else {
      this.tone(110, 0.5, 'sawtooth', 0.13, 440);
      this.tone(220, 0.4, 'square', 0.07, 440, 0.06);
    }
  }

  destroy(): void {
    this.runActive = false;
    this.paused = false;
    this.stopMusic();
    for (const oscillator of this.engineOscillators) {
      try {
        oscillator.stop();
      } catch {
        // An already stopped oscillator needs no further cleanup.
      }
    }
    this.engineOscillators = [];
    if (this.context) void this.context.close();
    this.context = undefined;
  }

  private createEngine(): void {
    if (!this.context || !this.engineBus) return;
    const low = this.context.createOscillator();
    low.type = 'sawtooth';
    low.frequency.value = 62;
    const high = this.context.createOscillator();
    high.type = 'sine';
    high.frequency.value = 124;
    const highGain = this.context.createGain();
    highGain.gain.value = 0.22;
    low.connect(this.engineBus);
    high.connect(highGain);
    highGain.connect(this.engineBus);
    low.start();
    high.start();
    this.engineOscillators = [low, high];
  }

  private startMusic(): void {
    if (this.muted || !this.context || this.musicTimer !== undefined) return;
    this.nextNoteTime = this.context.currentTime + 0.08;
    this.noteIndex = 0;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 90);
  }

  private stopMusic(): void {
    if (this.musicTimer !== undefined) window.clearInterval(this.musicTimer);
    this.musicTimer = undefined;
  }

  private scheduleMusic(): void {
    if (!this.context || !this.musicBus || this.context.state !== 'running') return;
    const bass = [55, 55, 65.41, 55, 82.41, 73.42, 65.41, 49];
    const melody = [220, 329.63, 440, 261.63, 392, 493.88, 329.63, 246.94];
    const now = this.context.currentTime;

    // Main-thread stalls and background timer throttling must not replay the past.
    if (this.nextNoteTime < now - 0.3) {
      const missedSteps = Math.floor((now - this.nextNoteTime) / 0.16);
      this.nextNoteTime += missedSteps * 0.16;
      this.noteIndex += missedSteps;
    }

    while (this.nextNoteTime < now + 0.24) {
      const step = this.noteIndex % 16;
      if (step % 2 === 0) {
        const index = (step / 2) % bass.length;
        this.tone(bass[index], 0.28, 'triangle', 0.14, 0, this.nextNoteTime, this.musicBus);
      }
      if (step === 2 || step === 6 || step === 10 || step === 14) {
        const index = Math.floor(step / 2) % melody.length;
        this.tone(melody[index], 0.18, 'sine', 0.075, 45, this.nextNoteTime, this.musicBus);
      }
      this.nextNoteTime += 0.16;
      this.noteIndex += 1;
    }
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    slide = 0,
    when?: number,
    destination?: AudioNode,
  ): void {
    if (this.muted || !this.context || !this.master) return;
    const start = when ?? this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(30, frequency), start);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(30, frequency + slide),
      start + duration,
    );
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(destination ?? this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect();
      gain.disconnect();
    });
  }

  private noise(duration: number, volume: number): void {
    if (this.muted || !this.context || !this.master) return;
    const frameCount = Math.floor(this.context.sampleRate * duration);
    const buffer = this.context.createBuffer(1, frameCount, this.context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < frameCount; index += 1) {
      channel[index] = (Math.random() * 2 - 1) * (1 - index / frameCount);
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    source.addEventListener('ended', () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    });
  }
}
