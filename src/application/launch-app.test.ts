import { describe, expect, it } from 'vitest';
import type { AppLauncher } from '../domain/app/app-launcher.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { LaunchApp } from './launch-app.js';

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

function fakeLauncher(outcome?: Error): AppLauncher & { calls: { address: string; app: string }[] } {
  const calls: { address: string; app: string }[] = [];
  return {
    calls,
    launch(target, app) {
      calls.push({ address: target.address, app });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function launchApp(state: Device['state'], launcher: AppLauncher): LaunchApp {
  return new LaunchApp([catalog([device(state)])], launcher);
}

describe('LaunchApp', () => {
  it.each([NAME, SERIAL])('launches on a booted device found by %s, passing its Address', async (id) => {
    const launcher = fakeLauncher();
    const result = await launchApp('booted', launcher).execute({ device: id, appId: APP });

    expect(result).toEqual({ ok: true, app: { id: APP } });
    expect(launcher.calls).toEqual([{ address: SERIAL, app: APP }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never launches', async () => {
    const launcher = fakeLauncher();
    const result = await launchApp('shutdown', launcher).execute({ device: NAME, appId: APP });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_BOOTED', hint: 'call device_boot first' } });
    expect(launcher.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the app identifier is also invalid', async () => {
    const launcher = fakeLauncher();
    const result = await launchApp('shutdown', launcher).execute({ device: NAME, appId: 'a;b' });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_BOOTED' } });
    expect(launcher.calls).toEqual([]);
  });

  it('rejects an invalid app identifier on a booted device without launching', async () => {
    const launcher = fakeLauncher();
    const result = await launchApp('booted', launcher).execute({ device: NAME, appId: 'a;b' });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    expect(launcher.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const launcher = fakeLauncher();
    const result = await launchApp('booted', launcher).execute({ device: 'Other_AVD', appId: APP });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_FOUND' } });
    expect(launcher.calls).toEqual([]);
  });

  it('carries code, message and hint of an APP_NOT_INSTALLED error from the launcher', async () => {
    const launcher = fakeLauncher(new DomainError('APP_NOT_INSTALLED', 'App x is not installed', 'check with app_info'));
    const result = await launchApp('booted', launcher).execute({ device: NAME, appId: APP });

    expect(result).toEqual({
      ok: false,
      error: { code: 'APP_NOT_INSTALLED', message: 'App x is not installed', hint: 'check with app_info' },
    });
  });

  it('turns an unexpected launcher error into COMMAND_FAILED', async () => {
    const result = await launchApp('booted', fakeLauncher(new Error('boom'))).execute({ device: NAME, appId: APP });

    expect(result).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'boom' } });
  });
});
