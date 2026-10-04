import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { ScreenPoint } from '../domain/input/screen-point.js';
import type { ScreenTapper } from '../domain/input/screen-tapper.js';
import { TapScreen } from './tap-screen.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeTapper(): ScreenTapper & { calls: { address: string; point: ScreenPoint }[] } {
  const calls: { address: string; point: ScreenPoint }[] = [];
  return {
    calls,
    tap(target, point) {
      calls.push({ address: target.address, point });
      return Promise.resolve();
    },
  };
}

function tapScreen(devices: Device[], tapper: ScreenTapper): TapScreen {
  return new TapScreen([catalog(devices)], tapper);
}

const full = { imageWidth: 1080, imageHeight: 2400, screenWidth: 1080, screenHeight: 2400 };

describe('TapScreen', () => {
  it('taps a booted device and returns both points', async () => {
    const tapper = fakeTapper();
    const result = await tapScreen([device('booted')], tapper).execute({ device: SERIAL, x: 210, y: 273, ...full });

    expect(result).toEqual({ imagePoint: { x: 210, y: 273 }, screenPoint: { x: 210, y: 273 } });
    expect(tapper.calls).toEqual([{ address: SERIAL, point: { x: 210, y: 273 } }]);
  });

  it('maps a point from a shrunk image before the port is called', async () => {
    const tapper = fakeTapper();
    const result = await tapScreen([device('booted')], tapper).execute({
      device: NAME,
      x: 105,
      y: 137,
      imageWidth: 540,
      imageHeight: 1200,
      screenWidth: 1080,
      screenHeight: 2400,
    });

    expect(result).toEqual({ imagePoint: { x: 105, y: 137 }, screenPoint: { x: 210, y: 274 } });
    expect(tapper.calls).toEqual([{ address: SERIAL, point: { x: 210, y: 274 } }]);
  });

  it('reports an unknown Device as DEVICE_NOT_FOUND', async () => {
    const tapper = fakeTapper();
    await expect(tapScreen([device('booted')], tapper).execute({ device: 'Other', x: 1, y: 1, ...full })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(tapper.calls).toEqual([]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never taps', async () => {
    const tapper = fakeTapper();
    await expect(tapScreen([device('shutdown')], tapper).execute({ device: NAME, x: 1, y: 1, ...full })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(tapper.calls).toEqual([]);
  });

  it.each([
    ['x beyond the image', { x: 1080, y: 0 }],
    ['negative y', { x: 0, y: -1 }],
    ['fractional x', { x: 1.5, y: 0 }],
    ['NaN y', { x: 0, y: Number.NaN }],
    ['zero image width', { x: 0, y: 0, imageWidth: 0 }],
    ['fractional screen height', { x: 0, y: 0, screenHeight: 2400.5 }],
  ])('rejects %s with INVALID_ARGUMENT and never taps', async (_label, override) => {
    const tapper = fakeTapper();
    const input = { device: NAME, ...full, ...override };
    await expect(tapScreen([device('booted')], tapper).execute(input)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(tapper.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_FOUND first when the coordinates are also invalid', async () => {
    const tapper = fakeTapper();
    await expect(tapScreen([device('booted')], tapper).execute({ device: 'Other', x: -5, y: 1, ...full })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
  });
});
