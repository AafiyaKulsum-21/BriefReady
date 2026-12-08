/**
 * Minimal typings for the Bun test API used in this repo. Bun is the runtime
 * for `bun test`; this avoids adding a second global type package that would
 * conflict with the Workers types.
 */
declare module 'bun:test' {
  type Matchers = {
    toBe(expected: unknown): void
    toEqual(expected: unknown): void
    toContain(expected: string): void
    toHaveLength(expected: number): void
    toBeDefined(): void
    toBeUndefined(): void
    toBeNull(): void
    toBeGreaterThan(expected: number): void
    toBeLessThan(expected: number): void
    toBeTruthy(): void
    toMatch(expected: RegExp | string): void
    not: Matchers
  }

  export function describe(name: string, fn: () => void): void
  export function test(name: string, fn: () => void | Promise<void>): void
  export function afterEach(fn: () => void): void
  export function expect(value: unknown): Matchers
}
