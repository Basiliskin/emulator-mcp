import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { ScreenCapturer } from '../domain/screen/screen-capturer.js';
import type { SavedScreenshot, ScreenshotStore } from '../domain/screen/screenshot-store.js';
import { TakeScreenshot } from './take-screenshot.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const SAVED: SavedScreenshot = { path: '/artifacts/screenshots/shot.png', sizeBytes: PNG.length };

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeCapturer(outcome?: Error): ScreenCapturer & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    capture(target) {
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
      calls.push({ address: target.address, png });
      return outcome ? Promise.reject(outcome) : Promise.resolve(SAVED);
    },
  };
}

function takeScreenshot(state: Device['state'], capturer: ScreenCapturer, store: ScreenshotStore): TakeScreenshot {
  return new TakeScreenshot([catalog([device(state)])], capturer, store);
}

describe('TakeScreenshot', () => {
  it('captures a booted device and returns where the store saved the bytes', async () => {
    const capturer = fakeCapturer();
    const store = fakeStore();
    const result = await takeScreenshot('booted', capturer, store).execute({ device: NAME });

    expect(result.screenshot).toEqual({ path: SAVED.path, sizeBytes: SAVED.sizeBytes });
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
});
