import { describe, expect, it } from 'vitest';
import type { AppDataClearer } from '../domain/app/app-data-clearer.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { ClearAppData } from './clear-app-data.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';
const APP = 'com.android.settings';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeClearer(outcome?: Error): AppDataClearer & { calls: { address: string; app: string }[] } {
  const calls: { address: string; app: string }[] = [];
  return {
    calls,
    clearData(target, app) {
      calls.push({ address: target.address, app });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function clearAppData(state: Device['state'], clearer: AppDataClearer): ClearAppData {
  return new ClearAppData([catalog([device(state)])], clearer);
}

const phone: Device = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
  state: 'booted',
};
const PHONE_ID = '00008110-001A2B3C4D5E801E';

describe('ClearAppData', () => {
  it.each([NAME, SERIAL])('clears data on a booted device found by %s, passing its Address', async (id) => {
    const clearer = fakeClearer();
    const result = await clearAppData('booted', clearer).execute({ device: id, appId: APP });

    expect(result).toEqual({ app: { id: APP } });
    expect(clearer.calls).toEqual([{ address: SERIAL, app: APP }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never clears', async () => {
    const clearer = fakeClearer();
    await expect(clearAppData('shutdown', clearer).execute({ device: NAME, appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', hint: 'call device_boot first' });
    expect(clearer.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the app identifier is also invalid', async () => {
    const clearer = fakeClearer();
    await expect(clearAppData('shutdown', clearer).execute({ device: NAME, appId: 'a;b' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(clearer.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_FOUND first when the device is unknown and the app identifier is invalid', async () => {
    const clearer = fakeClearer();
    await expect(clearAppData('booted', clearer).execute({ device: 'Other_AVD', appId: 'com.example;rm' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(clearer.calls).toEqual([]);
  });

  it('rejects an invalid app identifier on a booted device without clearing', async () => {
    const clearer = fakeClearer();
    await expect(clearAppData('booted', clearer).execute({ device: NAME, appId: 'a;b' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(clearer.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const clearer = fakeClearer();
    await expect(clearAppData('booted', clearer).execute({ device: 'Other_AVD', appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(clearer.calls).toEqual([]);
  });

  it('carries code, message and hint of a DomainError from the clearer', async () => {
    const clearer = fakeClearer(new DomainError('DEVICE_NOT_BOOTED', 'Device x has not finished booting', 'call device_boot'));
    await expect(clearAppData('booted', clearer).execute({ device: NAME, appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', message: 'Device x has not finished booting', hint: 'call device_boot' });
  });

  it('propagates an unexpected clearer error unchanged', async () => {
    const failure = new Error('boom');
    await expect(clearAppData('booted', fakeClearer(failure)).execute({ device: NAME, appId: APP })).rejects.toBe(failure);
  });

  it('refuses a Physical Device before parsing the app id, and never clears', async () => {
    const clearer = fakeClearer();
    await expect(new ClearAppData([catalog([phone])], clearer).execute({ device: PHONE_ID, appId: 'a;b' })).rejects.toMatchObject({ code: 'UNSUPPORTED_ON_PHYSICAL_DEVICE' });
    expect(clearer.calls).toEqual([]);
  });
});
