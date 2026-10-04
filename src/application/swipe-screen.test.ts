import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { ScreenPoint } from '../domain/input/screen-point.js';
import type { ScreenSwiper } from '../domain/input/screen-swiper.js';
import { SwipeScreen } from './swipe-screen.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

type SwipeCall = { address: string; from: ScreenPoint; to: ScreenPoint; durationMs: number };

function fakeSwiper(): ScreenSwiper & { calls: SwipeCall[] } {
  const calls: SwipeCall[] = [];
  return {
    calls,
    swipe(target, from, to, durationMs) {
      calls.push({ address: target.address, from, to, durationMs });
      return Promise.resolve();
    },
  };
}

function swipeScreen(devices: Device[], swiper: ScreenSwiper): SwipeScreen {
  return new SwipeScreen([catalog(devices)], swiper);
}

const full = { imageWidth: 1080, imageHeight: 2400, screenWidth: 1080, screenHeight: 2400 };
const points = { startX: 120, startY: 1800, endX: 480, endY: 800 };

describe('SwipeScreen', () => {
  it('swipes a booted device with the default duration and returns the Screen Points', async () => {
    const swiper = fakeSwiper();
    const result = await swipeScreen([device('booted')], swiper).execute({ device: SERIAL, ...points, ...full });

    expect(result).toEqual({ from: { x: 120, y: 1800 }, to: { x: 480, y: 800 }, durationMs: 300 });
    expect(swiper.calls).toEqual([{ address: SERIAL, from: { x: 120, y: 1800 }, to: { x: 480, y: 800 }, durationMs: 300 }]);
  });

  it('maps both points from a shrunk image before the port is called', async () => {
    const swiper = fakeSwiper();
    const result = await swipeScreen([device('booted')], swiper).execute({
      device: NAME,
      startX: 60,
      startY: 900,
      endX: 240,
      endY: 400,
      imageWidth: 540,
      imageHeight: 1200,
      screenWidth: 1080,
      screenHeight: 2400,
      durationMs: 800,
    });

    expect(result).toEqual({ from: { x: 120, y: 1800 }, to: { x: 480, y: 800 }, durationMs: 800 });
    expect(swiper.calls).toEqual([{ address: SERIAL, from: { x: 120, y: 1800 }, to: { x: 480, y: 800 }, durationMs: 800 }]);
  });

  it('reports an unknown Device as DEVICE_NOT_FOUND', async () => {
    const swiper = fakeSwiper();
    await expect(swipeScreen([device('booted')], swiper).execute({ device: 'Other', ...points, ...full })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(swiper.calls).toEqual([]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never swipes', async () => {
    const swiper = fakeSwiper();
    await expect(swipeScreen([device('shutdown')], swiper).execute({ device: NAME, ...points, ...full })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(swiper.calls).toEqual([]);
  });

  it.each([
    ['bad start x', { startX: 1080 }],
    ['bad start y', { startY: -1 }],
    ['bad end x', { endX: 1.5 }],
    ['bad end y', { endY: Number.NaN }],
    ['zero image height', { imageHeight: 0 }],
    ['fractional screen width', { screenWidth: 1080.5 }],
    ['zero duration', { durationMs: 0 }],
    ['duration over the limit', { durationMs: 5001 }],
  ])('rejects %s with INVALID_ARGUMENT and never swipes', async (_label, override) => {
    const swiper = fakeSwiper();
    const input = { device: NAME, ...points, ...full, ...override };
    await expect(swipeScreen([device('booted')], swiper).execute(input)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(swiper.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_FOUND first when the coordinates are also invalid', async () => {
    const swiper = fakeSwiper();
    await expect(swipeScreen([device('booted')], swiper).execute({ device: 'Other', ...points, startX: -5, ...full })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
  });
});
