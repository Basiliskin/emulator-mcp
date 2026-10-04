import { describe, expect, it } from 'vitest';
import { MaxWidth, type PixelSize } from '../domain/screen/max-width.js';
import type { ScreenshotShrinker } from '../domain/screen/screenshot-shrinker.js';
import { DomainError } from '../domain/shared/errors.js';
import { prepareInlineImage } from './inline-image.js';

const FULL = new Uint8Array([1, 1, 1]);
const SHRUNK = new Uint8Array([2, 2, 2]);
const SCREEN: PixelSize = { width: 1080, height: 2400 };

function fakeShrinker(overrides: { shrunkSize?: PixelSize; failure?: Error } = {}): ScreenshotShrinker & { shrinkCalls: PixelSize[] } {
  const shrinkCalls: PixelSize[] = [];
  return {
    shrinkCalls,
    readSize(png) {
      if (overrides.failure && png === FULL) throw overrides.failure;
      return png === SHRUNK ? (overrides.shrunkSize ?? { width: 540, height: 1200 }) : SCREEN;
    },
    shrink(_png, target) {
      shrinkCalls.push(target);
      return overrides.failure ? Promise.reject(overrides.failure) : Promise.resolve(SHRUNK);
    },
  };
}

describe('prepareInlineImage', () => {
  it.each([undefined, 1080, 2000])('returns the same bytes without shrinking for max width %s', async (raw) => {
    const shrinker = fakeShrinker();
    const result = await prepareInlineImage(FULL, raw === undefined ? undefined : MaxWidth.parse(raw), shrinker);

    expect(result.png).toBe(FULL);
    expect(shrinker.shrinkCalls).toEqual([]);
    expect(result.shownSize).toEqual(SCREEN);
    expect(result.screenSize).toEqual(SCREEN);
  });

  it('shrinks to the target and reports the size read back from the shrunk bytes', async () => {
    const shrinker = fakeShrinker();
    const result = await prepareInlineImage(FULL, MaxWidth.parse(540), shrinker);

    expect(shrinker.shrinkCalls).toEqual([{ width: 540, height: 1200 }]);
    expect(result.png).toBe(SHRUNK);
    expect(result.shownSize).toEqual({ width: 540, height: 1200 });
    expect(result.screenSize).toEqual(SCREEN);
  });

  it('reports the read-back size even when it differs from the target', async () => {
    const shrinker = fakeShrinker({ shrunkSize: { width: 541, height: 1201 } });
    const result = await prepareInlineImage(FULL, MaxWidth.parse(540), shrinker);

    expect(result.shownSize).toEqual({ width: 541, height: 1201 });
  });

  it('passes a DomainError from readSize through unchanged', async () => {
    const failure = new DomainError('SCREENSHOT_FAILED', 'no header', 'try again');
    await expect(prepareInlineImage(FULL, undefined, fakeShrinker({ failure }))).rejects.toBe(failure);
  });

  it('passes a DomainError from shrink through unchanged', async () => {
    const failure = new DomainError('SCREENSHOT_FAILED', 'cannot shrink', 'try again');
    const shrinker = fakeShrinker();
    shrinker.shrink = () => Promise.reject(failure);
    await expect(prepareInlineImage(FULL, MaxWidth.parse(540), shrinker)).rejects.toBe(failure);
  });
});
