import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { IMAGE_POINT_RULE, ImagePoint, parseSize, toScreenPoint } from './screen-point.js';

const SCREEN = { width: 1080, height: 2400 };
const HALF = { width: 540, height: 1200 };
const ROUNDED = { width: 400, height: 889 };

function map(x: number, y: number, image: { width: number; height: number }, screen = SCREEN) {
  return toScreenPoint(ImagePoint.parse(x, y, image), image, screen);
}

describe('toScreenPoint', () => {
  it.each([
    [0, 0],
    [500, 1000],
    [1079, 2399],
  ])('returns (%i, %i) unchanged when the image is the screen size', (x, y) => {
    expect(map(x, y, SCREEN)).toEqual({ x, y });
  });

  it('scales a half-size image by two on both axes', () => {
    expect(map(270, 600, HALF)).toEqual({ x: 540, y: 1200 });
  });

  it('maps the four corners of a half-size image to points inside the screen', () => {
    expect(map(0, 0, HALF)).toEqual({ x: 0, y: 0 });
    expect(map(539, 0, HALF)).toEqual({ x: 1078, y: 0 });
    expect(map(0, 1199, HALF)).toEqual({ x: 0, y: 2398 });
    expect(map(539, 1199, HALF)).toEqual({ x: 1078, y: 2398 });
  });

  it('uses a separate ratio per axis when the image height was rounded', () => {
    expect(map(399, 888, ROUNDED)).toEqual({ x: 1077, y: 2397 });
  });

  it('rounds to the nearest whole pixel rather than flooring', () => {
    expect(map(1, 1, { width: 2, height: 2 }, { width: 5, height: 5 })).toEqual({ x: 3, y: 3 });
  });

  it('clamps to the last pixel when an image larger than the screen rounds up to the screen edge', () => {
    expect(map(999, 999, { width: 1000, height: 1000 }, { width: 500, height: 500 })).toEqual({ x: 499, y: 499 });
  });

  it('does not change its arguments and returns equal results on repeat calls', () => {
    const point = ImagePoint.parse(270, 600, HALF);
    const first = toScreenPoint(point, HALF, SCREEN);
    const second = toScreenPoint(point, HALF, SCREEN);
    expect(second).toEqual(first);
    expect(point).toEqual({ x: 270, y: 600 });
    expect(HALF).toEqual({ width: 540, height: 1200 });
    expect(SCREEN).toEqual({ width: 1080, height: 2400 });
  });
});

describe('ImagePoint.parse', () => {
  it('accepts the first and last pixel of the image', () => {
    expect(ImagePoint.parse(0, 0, HALF)).toEqual({ x: 0, y: 0 });
    expect(ImagePoint.parse(539, 1199, HALF)).toEqual({ x: 539, y: 1199 });
  });

  it.each([
    ['x', 540, 0, '540'],
    ['y', 0, 1200, '1200'],
    ['x', -1, 0, '-1'],
    ['y', 0, -1, '-1'],
    ['x', 0.5, 0, '0.5'],
    ['y', 0, 10.25, '10.25'],
    ['x', Number.NaN, 0, 'NaN'],
    ['y', 0, Number.NaN, 'NaN'],
    ['x', Number.POSITIVE_INFINITY, 0, 'Infinity'],
    ['y', 0, Number.NEGATIVE_INFINITY, '-Infinity'],
  ])('rejects a bad %s (x=%s, y=%s)', (axis, x, y, shown) => {
    const error = (() => {
      try {
        ImagePoint.parse(x, y, HALF);
      } catch (e) {
        return e;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: 'INVALID_ARGUMENT', message: `Invalid ${axis}: ${shown}` });
    expect((error as DomainError).hint).toContain(IMAGE_POINT_RULE);
  });
});

describe('parseSize', () => {
  it('returns the width and height of a valid size', () => {
    expect(parseSize('image', 540, 1200)).toEqual({ width: 540, height: 1200 });
    expect(parseSize('screen', 1, 1)).toEqual({ width: 1, height: 1 });
  });

  it.each([
    ['image', 'width', 0, 1200, '0'],
    ['image', 'height', 540, -3, '-3'],
    ['image', 'width', 540.5, 1200, '540.5'],
    ['image', 'height', 540, Number.NaN, 'NaN'],
    ['screen', 'width', 0, 2400, '0'],
    ['screen', 'height', 1080, -1, '-1'],
    ['screen', 'width', 1080.5, 2400, '1080.5'],
    ['screen', 'height', 1080, Number.POSITIVE_INFINITY, 'Infinity'],
  ])('rejects a bad %s %s (%s x %s)', (kind, side, width, height, shown) => {
    expect(() => parseSize(kind as 'image' | 'screen', width, height)).toThrow(DomainError);
    expect(() => parseSize(kind as 'image' | 'screen', width, height)).toThrow(
      expect.objectContaining({ code: 'INVALID_ARGUMENT', message: `Invalid ${kind}_${side}: ${shown}` }),
    );
    try {
      parseSize(kind as 'image' | 'screen', width, height);
    } catch (e) {
      expect((e as DomainError).hint).toContain('screen_screenshot returned');
    }
  });
});
