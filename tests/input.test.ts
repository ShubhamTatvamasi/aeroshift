import { describe, expect, it } from 'vitest';
import { FlightInput } from '../src/game/input';

describe('FlightInput', () => {
  it('keeps thrust active while any keyboard key remains held', () => {
    const input = new FlightInput();
    input.pressKey('KeyW');
    input.pressKey('Space');

    input.releaseKey('KeyW');
    expect(input.isActive).toBe(true);

    input.releaseKey('Space');
    expect(input.isActive).toBe(false);
  });

  it('ignores unrelated pointer releases and supports multiple touches', () => {
    const input = new FlightInput();
    input.pressPointer(1);
    input.pressPointer(2);

    input.releasePointer(99);
    expect(input.isActive).toBe(true);

    input.releasePointer(2);
    expect(input.isActive).toBe(true);

    input.releasePointer(1);
    expect(input.isActive).toBe(false);
  });

  it('does not cancel a held key when a pointer is released', () => {
    const input = new FlightInput();
    input.pressKey('Space');
    input.pressPointer(7);

    input.releasePointer(7);
    expect(input.isActive).toBe(true);
  });

  it('clears all held input together', () => {
    const input = new FlightInput();
    input.pressKey('ArrowUp');
    input.pressPointer(3);
    input.clear();
    expect(input.isActive).toBe(false);
  });
});
