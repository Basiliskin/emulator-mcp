import { describe, expect, it } from 'vitest';
import type { DeviceBooter } from '../domain/device/device-booter.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { BootDevice } from './boot-device.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  return {
    id: DeviceId.parse(state === 'shutdown' ? NAME : SERIAL),
    platform: 'android',
    name: NAME,
    state,
    type: 'emulator',
  };
}

function catalog(devices: Device[] | Error): DeviceCatalog & { calls: number } {
  return {
    calls: 0,
    listDevices() {
      this.calls += 1;
      return devices instanceof Error ? Promise.reject(devices) : Promise.resolve(devices);
    },
  };
}

type BooterCall = { method: 'start'; name: string } | { method: 'wait'; name: string; serial: string; signal?: AbortSignal };

function fakeBooter(options: { waitError?: Error; startError?: Error } = {}): DeviceBooter & { calls: BooterCall[] } {
  const calls: BooterCall[] = [];
  return {
    calls,
    startEmulator(name) {
      calls.push({ method: 'start', name });
      return options.startError ? Promise.reject(options.startError) : Promise.resolve(DeviceId.parse(SERIAL));
    },
    waitUntilBooted(target, opts) {
      calls.push({
        method: 'wait',
        name: target.name,
        serial: target.serial,
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
      return options.waitError ? Promise.reject(options.waitError) : Promise.resolve();
    },
  };
}

describe('BootDevice', () => {
  it('starts a shut-down device, then waits on the serial the start returned', async () => {
    const booter = fakeBooter();
    const result = await new BootDevice([catalog([device('shutdown')])], booter).execute({ device: NAME });

    expect(result).toEqual({
      ok: true,
      device: { id: SERIAL, platform: 'android', name: NAME, state: 'booted', type: 'emulator' },
    });
    expect(booter.calls).toEqual([
      { method: 'start', name: NAME },
      { method: 'wait', name: NAME, serial: SERIAL },
    ]);
  });

  it.each(['booted', 'offline'] as const)('only waits for a %s device, never starting a second instance', async (state) => {
    const booter = fakeBooter();
    const result = await new BootDevice([catalog([device(state)])], booter).execute({ device: NAME });

    expect(result).toMatchObject({ ok: true, device: { id: SERIAL, state: 'booted' } });
    expect(booter.calls).toEqual([{ method: 'wait', name: NAME, serial: SERIAL }]);
  });

  it('finds the device by name and by serial, across catalogs', async () => {
    for (const device_ of [NAME, SERIAL]) {
      const booter = fakeBooter();
      const result = await new BootDevice([catalog([]), catalog([device('booted')])], booter).execute({ device: device_ });
      expect(result).toMatchObject({ ok: true, device: { id: SERIAL, name: NAME } });
    }
  });

  it('returns DEVICE_NOT_FOUND with a device_list hint for an unknown device', async () => {
    const booter = fakeBooter();
    const result = await new BootDevice([catalog([device('shutdown')])], booter).execute({ device: 'Other_AVD' });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_FOUND' } });
    expect(JSON.stringify(result)).toContain('device_list');
    expect(booter.calls).toEqual([]);
  });

  it.each(['', '-wipe-data', 'a b'])('rejects %j as INVALID_ARGUMENT without touching any collaborator', async (raw) => {
    const devices = catalog([device('shutdown')]);
    const booter = fakeBooter();
    const result = await new BootDevice([devices], booter).execute({ device: raw });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    expect(devices.calls).toBe(0);
    expect(booter.calls).toEqual([]);
  });

  it.each(['COMMAND_TIMEOUT', 'COMMAND_FAILED'] as const)('carries %s from the booter with message and hint', async (code) => {
    const booter = fakeBooter({ waitError: new DomainError(code, 'boom', 'try again') });
    const result = await new BootDevice([catalog([device('booted')])], booter).execute({ device: NAME });

    expect(result).toEqual({ ok: false, error: { code, message: 'boom', hint: 'try again' } });
  });

  it('carries a start failure from the booter', async () => {
    const booter = fakeBooter({ startError: new DomainError('COMMAND_FAILED', 'emulator exited early') });
    const result = await new BootDevice([catalog([device('shutdown')])], booter).execute({ device: NAME });

    expect(result).toMatchObject({ ok: false, error: { code: 'COMMAND_FAILED', message: 'emulator exited early' } });
  });

  it('carries a catalog failure and wraps an unexpected throw in the envelope', async () => {
    const booter = fakeBooter();
    const missing = await new BootDevice([catalog(new DomainError('ADB_NOT_FOUND', 'no adb'))], booter).execute({ device: NAME });
    const unexpected = await new BootDevice([catalog(new Error('kaput'))], booter).execute({ device: NAME });

    expect(missing).toMatchObject({ ok: false, error: { code: 'ADB_NOT_FOUND' } });
    expect(unexpected).toMatchObject({ ok: false, error: { code: 'COMMAND_FAILED', message: 'kaput' } });
  });

  it('passes the abort signal to the booter by identity', async () => {
    const controller = new AbortController();
    const booter = fakeBooter();
    await new BootDevice([catalog([device('booted')])], booter).execute({ device: NAME }, { signal: controller.signal });

    expect(booter.calls[0]).toMatchObject({ method: 'wait' });
    expect((booter.calls[0] as { signal?: AbortSignal }).signal).toBe(controller.signal);
  });
});
