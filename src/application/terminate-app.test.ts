import { describe, expect, it } from 'vitest';
import type { AppTerminator } from '../domain/app/app-terminator.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { TerminateApp } from './terminate-app.js';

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

function fakeTerminator(outcome?: Error): AppTerminator & { calls: { address: string; app: string }[] } {
  const calls: { address: string; app: string }[] = [];
  return {
    calls,
    terminate(target, app) {
      calls.push({ address: target.address, app });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function terminateApp(state: Device['state'], terminator: AppTerminator): TerminateApp {
  return new TerminateApp([catalog([device(state)])], terminator);
}

describe('TerminateApp', () => {
  it.each([NAME, SERIAL])('terminates on a booted device found by %s, passing its Address', async (id) => {
    const terminator = fakeTerminator();
    const result = await terminateApp('booted', terminator).execute({ device: id, appId: APP });

    expect(result).toEqual({ ok: true, app: { id: APP } });
    expect(terminator.calls).toEqual([{ address: SERIAL, app: APP }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never terminates', async () => {
    const terminator = fakeTerminator();
    const result = await terminateApp('shutdown', terminator).execute({ device: NAME, appId: APP });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_BOOTED', hint: 'call device_boot first' } });
    expect(terminator.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the app identifier is also invalid', async () => {
    const terminator = fakeTerminator();
    const result = await terminateApp('shutdown', terminator).execute({ device: NAME, appId: 'a;b' });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_BOOTED' } });
    expect(terminator.calls).toEqual([]);
  });

  it('rejects an invalid app identifier on a booted device without terminating', async () => {
    const terminator = fakeTerminator();
    const result = await terminateApp('booted', terminator).execute({ device: NAME, appId: 'a;b' });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    expect(terminator.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const terminator = fakeTerminator();
    const result = await terminateApp('booted', terminator).execute({ device: 'Other_AVD', appId: APP });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_FOUND' } });
    expect(terminator.calls).toEqual([]);
  });

  it('carries code, message and hint of a DomainError from the terminator', async () => {
    const terminator = fakeTerminator(new DomainError('DEVICE_NOT_BOOTED', 'Device x has not finished booting', 'call device_boot'));
    const result = await terminateApp('booted', terminator).execute({ device: NAME, appId: APP });

    expect(result).toEqual({
      ok: false,
      error: { code: 'DEVICE_NOT_BOOTED', message: 'Device x has not finished booting', hint: 'call device_boot' },
    });
  });

  it('turns an unexpected terminator error into COMMAND_FAILED', async () => {
    const result = await terminateApp('booted', fakeTerminator(new Error('boom'))).execute({ device: NAME, appId: APP });

    expect(result).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'boom' } });
  });
});
