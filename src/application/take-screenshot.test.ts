import { beforeEach, describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { PixelSize } from '../domain/screen/max-width.js';
import type { ScreenCapturer } from '../domain/screen/screen-capturer.js';
import type { ScreenshotShrinker } from '../domain/screen/screenshot-shrinker.js';
import type { SavedScreenshot, ScreenshotStore } from '../domain/screen/screenshot-store.js';
import { DomainError } from '../domain/shared/errors.js';
import { TakeScreenshot } from './take-screenshot.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const SHRUNK = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);
const SCREEN: PixelSize = { width: 1080, height: 2400 };
const SAVED: SavedScreenshot = { path: '/artifacts/screenshots/shot.png', sizeBytes: PNG.length };

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

let log: string[] = [];

function fakeCapturer(outcome?: Error): ScreenCapturer & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    capture(target) {
      log.push('capture');
      calls.push(target.address);
      return outcome ? Promise.reject(outcome) : Promise.resolve(PNG);
    },
  };
}

function fakeStore(outcome?: Error): ScreenshotStore & { calls: { address: string; png: Uint8Array }[] } {
  const calls: { address: string; png: Uint8Array }[] = [];
  return {
    calls,
    save(target, png) {
      log.push('save');
      calls.push({ address: target.address, png });
      return outcome ? Promise.reject(outcome) : Promise.resolve(SAVED);
    },
  };
}

function fakeShrinker(failures: { readSize?: Error; shrink?: Error } = {}): ScreenshotShrinker & { shrinkCalls: PixelSize[] } {
  const shrinkCalls: PixelSize[] = [];
  return {
    shrinkCalls,
    readSize(png) {
      log.push('readSize');
      if (failures.readSize) throw failures.readSize;
      return png === SHRUNK ? { width: 540, height: 1200 } : SCREEN;
    },
    shrink(_png, target) {
      log.push('shrink');
      shrinkCalls.push(target);
      return failures.shrink ? Promise.reject(failures.shrink) : Promise.resolve(SHRUNK);
    },
  };
}

function takeScreenshot(state: Device['state'], capturer: ScreenCapturer, store: ScreenshotStore, shrinker: ScreenshotShrinker = fakeShrinker()): TakeScreenshot {
  return new TakeScreenshot([catalog([device(state)])], capturer, store, shrinker);
}

describe('TakeScreenshot', () => {
  beforeEach(() => {
    log = [];
  });

  it('captures a booted device and returns where the store saved the bytes', async () => {
    const capturer = fakeCapturer();
    const store = fakeStore();
    const result = await takeScreenshot('booted', capturer, store).execute({ device: NAME });

    expect(result.screenshot).toEqual({ path: SAVED.path, sizeBytes: SAVED.sizeBytes, shownSize: SCREEN, screenSize: SCREEN });
    expect(result.png).toBe(PNG);
    expect(capturer.calls).toEqual([SERIAL]);
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0]?.address).toBe(SERIAL);
    expect(store.calls[0]?.png).toBe(PNG);
  });

  it('rejects an invalid identifier with INVALID_ARGUMENT and calls neither port', async () => {
    const capturer = fakeCapturer();
    const store = fakeStore();
    await expect(takeScreenshot('booted', capturer, store).execute({ device: 'bad id!' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(capturer.calls).toEqual([]);
    expect(store.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_FOUND for an unknown device', async () => {
    const capturer = fakeCapturer();
    const store = fakeStore();
    await expect(takeScreenshot('booted', capturer, store).execute({ device: 'Other_Device' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(capturer.calls).toEqual([]);
    expect(store.calls).toEqual([]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never captures', async () => {
    const capturer = fakeCapturer();
    const store = fakeStore();
    await expect(takeScreenshot('shutdown', capturer, store).execute({ device: NAME })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(capturer.calls).toEqual([]);
    expect(store.calls).toEqual([]);
  });

  it('passes a capturer error through and never saves', async () => {
    const failure = new Error('capture failed');
    const store = fakeStore();
    await expect(takeScreenshot('booted', fakeCapturer(failure), store).execute({ device: NAME })).rejects.toBe(failure);
    expect(store.calls).toEqual([]);
  });

  it('passes a store error through', async () => {
    const failure = new Error('disk full');
    await expect(takeScreenshot('booted', fakeCapturer(), fakeStore(failure)).execute({ device: NAME })).rejects.toBe(failure);
  });

  it('saves the full-size bytes before shrinking and returns the shrunk bytes for a smaller max width', async () => {
    const store = fakeStore();
    const shrinker = fakeShrinker();
    const result = await takeScreenshot('booted', fakeCapturer(), store, shrinker).execute({ device: NAME, maxWidth: 540 });

    expect(log).toEqual(['capture', 'save', 'readSize', 'shrink', 'readSize']);
    expect(store.calls[0]?.png).toBe(PNG);
    expect(shrinker.shrinkCalls).toEqual([{ width: 540, height: 1200 }]);
    expect(result.png).toBe(SHRUNK);
    expect(result.screenshot).toEqual({ path: SAVED.path, sizeBytes: SAVED.sizeBytes, shownSize: { width: 540, height: 1200 }, screenSize: SCREEN });
  });

  it('returns the captured bytes untouched for a max width at or above the real width', async () => {
    const shrinker = fakeShrinker();
    const result = await takeScreenshot('booted', fakeCapturer(), fakeStore(), shrinker).execute({ device: NAME, maxWidth: 2000 });
    expect(result.png).toBe(PNG);
    expect(shrinker.shrinkCalls).toEqual([]);
  });

  it.each([0, -5, 1.5])('refuses max width %s before any device lookup, capture, save or shrink', async (maxWidth) => {
    const capturer = fakeCapturer();
    const store = fakeStore();
    const shrinker = fakeShrinker();
    const lookups: string[] = [];
    const watched: DeviceCatalog = { listDevices: () => { lookups.push('list'); return Promise.resolve([device('booted')]); } };

    await expect(new TakeScreenshot([watched], capturer, store, shrinker).execute({ device: NAME, maxWidth })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    expect(lookups).toEqual([]);
    expect(log).toEqual([]);
  });

  it('keeps the full-size file and tells the agent so when shrinking fails', async () => {
    const store = fakeStore();
    const shrinker = fakeShrinker({ shrink: new DomainError('SCREENSHOT_FAILED', 'cannot shrink', 'try again') });
    const failure: unknown = await takeScreenshot('booted', fakeCapturer(), store, shrinker)
      .execute({ device: NAME, maxWidth: 540 })
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ code: 'SCREENSHOT_FAILED', message: 'cannot shrink' });
    expect((failure as DomainError).hint).toContain('full-size Screenshot file was saved');
    expect((failure as DomainError).hint).toContain('without max_width');
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0]?.png).toBe(PNG);
  });

  it('keeps the full-size file when the header is unreadable and max width is omitted', async () => {
    const store = fakeStore();
    const shrinker = fakeShrinker({ readSize: new DomainError('SCREENSHOT_FAILED', 'no header', 'try again') });
    const failure: unknown = await takeScreenshot('booted', fakeCapturer(), store, shrinker)
      .execute({ device: NAME })
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ code: 'SCREENSHOT_FAILED' });
    expect((failure as DomainError).hint).toContain('full-size Screenshot file was saved');
    expect((failure as DomainError).hint).not.toContain('without max_width');
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0]?.png).toBe(PNG);
  });
});
