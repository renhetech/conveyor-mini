import { describe, expect, it } from 'vitest';

describe('sim smoke', () => {
  it('runs in a pure non-DOM environment', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
    expect(1 + 1).toBe(2);
  });
});
