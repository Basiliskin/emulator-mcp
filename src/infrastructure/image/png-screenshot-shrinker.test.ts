import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../domain/shared/errors.js';
import { PngScreenshotShrinker } from './png-screenshot-shrinker.js';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function solidPng(width: number, height: number, rgba: readonly number[], idat?: Uint8Array): Uint8Array {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgba).flat())]);
  const pixels = idat ?? deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Uint8Array.from(
    Buffer.concat([Buffer.from(SIGNATURE), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', new Uint8Array())]),
  );
}

function failureOf(run: () => unknown): DomainError {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('expected a DomainError');
}

async function asyncFailureOf(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('expected a DomainError');
}

function expectScreenshotFailed(error: DomainError): void {
  expect(error.code).toBe('SCREENSHOT_FAILED');
  expect(error.hint).toContain('max_width');
}

function decodedPixels(png: Uint8Array): Buffer {
  const bytes = Buffer.from(png);
  const idatAt = bytes.indexOf('IDAT', 0, 'ascii');
  const length = bytes.readUInt32BE(idatAt - 4);
  return inflateSync(bytes.subarray(idatAt + 4, idatAt + 4 + length));
}

describe('PngScreenshotShrinker.readSize', () => {
  const shrinker = new PngScreenshotShrinker();

  it('reads width and height from the header', () => {
    expect(shrinker.readSize(solidPng(8, 6, [10, 20, 30, 255]))).toEqual({ width: 8, height: 6 });
  });

  it('reads a view into a larger buffer at its own offset', () => {
    const png = solidPng(8, 6, [10, 20, 30, 255]);
    const padded = new Uint8Array(png.length + 5);
    padded.set(png, 5);
    expect(shrinker.readSize(padded.subarray(5))).toEqual({ width: 8, height: 6 });
  });

  it('refuses empty input', () => {
    expectScreenshotFailed(failureOf(() => shrinker.readSize(new Uint8Array())));
  });

  it('refuses input shorter than the header', () => {
    expectScreenshotFailed(failureOf(() => shrinker.readSize(solidPng(8, 6, [0, 0, 0, 255]).subarray(0, 20))));
  });

  it('refuses a wrong signature', () => {
    const png = Uint8Array.from(solidPng(8, 6, [0, 0, 0, 255]));
    png[1] = 0x51;
    expectScreenshotFailed(failureOf(() => shrinker.readSize(png)));
  });

  it('refuses a first chunk that is not IHDR', () => {
    const png = Uint8Array.from(solidPng(8, 6, [0, 0, 0, 255]));
    png.set(Buffer.from('IDAT', 'ascii'), 12);
    expectScreenshotFailed(failureOf(() => shrinker.readSize(png)));
  });
});

describe('PngScreenshotShrinker.shrink', () => {
  const shrinker = new PngScreenshotShrinker();

  it('returns a complete PNG of the target size and keeps a solid colour', async () => {
    const source = solidPng(8, 6, [200, 100, 50, 255]);
    const shrunk = await shrinker.shrink(source, { width: 4, height: 3 });
    expect(Array.from(shrunk.subarray(0, 8))).toEqual(SIGNATURE);
    expect(shrinker.readSize(shrunk)).toEqual({ width: 4, height: 3 });
    const bytes = Buffer.from(shrunk);
    expect(bytes.includes('IDAT', 0, 'ascii')).toBe(true);
    expect(bytes.subarray(-8, -4).toString('ascii')).toBe('IEND');
    expect(Array.from(decodedPixels(shrunk).subarray(1, 5))).toEqual([200, 100, 50, 255]);
  });

  it('leaves the input bytes unchanged and returns a new array', async () => {
    const source = solidPng(8, 6, [200, 100, 50, 255]);
    const copy = Uint8Array.from(source);
    const shrunk = await shrinker.shrink(source, { width: 4, height: 3 });
    expect(source).toEqual(copy);
    expect(shrunk).not.toBe(source);
    expect(shrunk).toBeInstanceOf(Uint8Array);
  });

  it('turns a library failure on broken pixel data into SCREENSHOT_FAILED', async () => {
    const broken = solidPng(8, 6, [0, 0, 0, 255], Uint8Array.from([1, 2, 3, 4, 5]));
    expectScreenshotFailed(await asyncFailureOf(shrinker.shrink(broken, { width: 4, height: 3 })));
  });

  it('turns bytes that are not a PNG into SCREENSHOT_FAILED', async () => {
    expectScreenshotFailed(await asyncFailureOf(shrinker.shrink(Uint8Array.from([1, 2, 3]), { width: 4, height: 3 })));
  });
});
