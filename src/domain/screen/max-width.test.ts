import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { MAX_WIDTH_RULE, MaxWidth, shownSizeFor, type PixelSize } from './max-width.js';

function rejection(raw: number): DomainError {
  try {
    MaxWidth.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${String(raw)} to be rejected`);
}

describe('MaxWidth.parse', () => {
  it.each([
    ['zero', 0],
    ['a negative number', -5],
    ['a negative fraction', -0.5],
    ['a fraction', 1.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['negative Infinity', Number.NEGATIVE_INFINITY],
  ])('refuses %s with INVALID_ARGUMENT and a hint that offers leaving it out', (_label, raw) => {
    const error = rejection(raw);

    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.message).toContain(String(raw));
    expect(error.hint).toContain(MAX_WIDTH_RULE);
    expect(error.hint).toContain('whole number of pixels, 1 or more');
    expect(error.hint).toContain('leave max_width out');
  });

  it.each([1, 540, 1080])('accepts %i and returns it as a number', (raw) => {
    expect(MaxWidth.parse(raw) + 0).toBe(raw);
  });
});

describe('MAX_WIDTH_RULE', () => {
  it('names the whole-number, aspect-ratio and never-enlarged rules', () => {
    expect(MAX_WIDTH_RULE).toContain('whole number');
    expect(MAX_WIDTH_RULE).toContain('1 or more');
    expect(MAX_WIDTH_RULE).toContain('aspect ratio is kept');
    expect(MAX_WIDTH_RULE).toContain('never enlarged');
  });
});

describe('shownSizeFor', () => {
  const screen: PixelSize = { width: 1080, height: 2400 };

  it('returns the Screen Size object itself when Max Width is omitted', () => {
    expect(shownSizeFor(screen, undefined)).toBe(screen);
  });

  it.each([
    ['equal to the real width', 1080],
    ['larger than the real width', 2000],
  ])('returns the Screen Size object itself when Max Width is %s', (_label, raw) => {
    expect(shownSizeFor(screen, MaxWidth.parse(raw))).toBe(screen);
  });

  it.each([
    [540, { width: 540, height: 1200 }],
    [400, { width: 400, height: 889 }],
    [1079, { width: 1079, height: 2398 }],
  ])('shrinks 1080x2400 to Max Width %i', (raw, expected) => {
    expect(shownSizeFor(screen, MaxWidth.parse(raw))).toEqual(expected);
  });

  it('rounds an exact half up', () => {
    expect(shownSizeFor({ width: 4, height: 3 }, MaxWidth.parse(1))).toEqual({ width: 1, height: 1 });
    expect(shownSizeFor({ width: 6, height: 5 }, MaxWidth.parse(3))).toEqual({ width: 3, height: 3 });
  });

  it('keeps the height at 1 on a very wide flat screen', () => {
    expect(shownSizeFor({ width: 4000, height: 10 }, MaxWidth.parse(100))).toEqual({ width: 100, height: 1 });
  });

  it('never exceeds the Screen Size width and returns whole numbers', () => {
    for (const raw of [1, 7, 400, 540, 1079, 1080, 5000]) {
      const shown = shownSizeFor(screen, MaxWidth.parse(raw));
      expect(shown.width).toBeLessThanOrEqual(screen.width);
      expect(Number.isInteger(shown.width)).toBe(true);
      expect(Number.isInteger(shown.height)).toBe(true);
    }
  });
});
