import { describe, expect, it } from 'vitest';
import type { AppUninstaller } from '../domain/app/app-uninstaller.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { UninstallApp } from './uninstall-app.js';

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

function fakeUninstaller(outcome?: Error): AppUninstaller & { calls: { address: string; app: string }[] } {
  const calls: { address: string; app: string }[] = [];
  return {
    calls,
    uninstall(target, app) {
      calls.push({ address: target.address, app });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function uninstallApp(state: Device['state'], uninstaller: AppUninstaller): UninstallApp {
  return new UninstallApp([catalog([device(state)])], uninstaller);
}

describe('UninstallApp', () => {
  it.each([NAME, SERIAL])('uninstalls from a booted device found by %s, passing its Address', async (id) => {
    const uninstaller = fakeUninstaller();
    const result = await uninstallApp('booted', uninstaller).execute({ device: id, appId: APP });

    expect(result).toEqual({ app: { id: APP } });
    expect(uninstaller.calls).toEqual([{ address: SERIAL, app: APP }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never uninstalls', async () => {
    const uninstaller = fakeUninstaller();
    await expect(uninstallApp('shutdown', uninstaller).execute({ device: NAME, appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', message: `Device ${NAME} is not running`, hint: 'call device_boot first' });
    expect(uninstaller.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the app identifier is also invalid', async () => {
    const uninstaller = fakeUninstaller();
    await expect(uninstallApp('shutdown', uninstaller).execute({ device: NAME, appId: 'a;b' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(uninstaller.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_FOUND first when the device is unknown and the app identifier is invalid', async () => {
    const uninstaller = fakeUninstaller();
    await expect(uninstallApp('booted', uninstaller).execute({ device: 'Other_AVD', appId: 'com.example;rm' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(uninstaller.calls).toEqual([]);
  });

  it('rejects an invalid app identifier on a booted device without uninstalling', async () => {
    const uninstaller = fakeUninstaller();
    await expect(uninstallApp('booted', uninstaller).execute({ device: NAME, appId: 'a;b' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(uninstaller.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const uninstaller = fakeUninstaller();
    await expect(uninstallApp('booted', uninstaller).execute({ device: 'Other_AVD', appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND', message: 'No device named or addressed Other_AVD' });
    expect(uninstaller.calls).toEqual([]);
  });

  it('carries code, message and hint of a DomainError from the uninstaller', async () => {
    const uninstaller = fakeUninstaller(new DomainError('DEVICE_NOT_BOOTED', 'Device x has not finished booting', 'call device_boot'));
    await expect(uninstallApp('booted', uninstaller).execute({ device: NAME, appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', message: 'Device x has not finished booting', hint: 'call device_boot' });
  });

  it('propagates an unexpected uninstaller error unchanged', async () => {
    const failure = new Error('boom');
    await expect(uninstallApp('booted', fakeUninstaller(failure)).execute({ device: NAME, appId: APP })).rejects.toBe(failure);
  });
});
