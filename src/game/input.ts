/** Tracks every held input independently so releasing one cannot cancel another. */
export class FlightInput {
  private readonly keys = new Set<string>();
  private readonly pointers = new Set<number>();

  get isActive(): boolean {
    return this.keys.size > 0 || this.pointers.size > 0;
  }

  pressKey(code: string): void {
    this.keys.add(code);
  }

  releaseKey(code: string): void {
    this.keys.delete(code);
  }

  pressPointer(pointerId: number): void {
    this.pointers.add(pointerId);
  }

  releasePointer(pointerId: number): void {
    this.pointers.delete(pointerId);
  }

  clear(): void {
    this.keys.clear();
    this.pointers.clear();
  }
}
