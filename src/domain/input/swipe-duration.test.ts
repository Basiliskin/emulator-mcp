import { describe, expect, it } from 'vitest';
import { SwipeDuration } from './swipe-duration.js';

describe('SwipeDuration.parse', () => {
  it('defaults to 300 when absent', () => {
    expect(SwipeDuration.parse()).toBe(300);
  });

  it.each([1, 300, 5000])('accepts %i', (value) => {
    expect(SwipeDuration.parse(value)).toBe(value);
  });

  it.each([0, 5001, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s with INVALID_ARGUMENT and a range hint', (value) => {
    expect(() => SwipeDuration.parse(value)).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT', hint: expect.stringContaining('1 to 5000') as string }));
  });
});
