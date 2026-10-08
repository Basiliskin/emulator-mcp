import { describe, expect, it } from 'vitest';
import type { DeviceBooter } from '../domain/device/device-booter.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device, RunningDevice } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { BootDevice } from './boot-device.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

const unnamed: RunningDevice = {
  platform: 'android',
  type: 'emulator',
  name: undefined,
  address: DeviceId.parse(SERIAL),
  state: 'offline',
};

function catalog(devices: Device[] | Error): DeviceCatalog & { calls: number } {
  return {
    calls: 0,
    listDevices() {
      this.calls += 1;
      return devices instanceof Error ? Promise.reject(devices) : Promise.resolve(devices);
    },
  };
}

type BooterCall = { method: 'start'; name: string } | { method: 'wait'; name: string; address: string; signal?: AbortSignal };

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
        address: target.address,
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
      return options.waitError ? Promise.reject(options.waitError) : Promise.resolve();
    },
  };
}

const phone: Device = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
  state: 'booted',
};

describe('BootDevice', () => {
  it('starts a shut-down device, then waits on the Address the start returned', async () => {
    const booter = fakeBooter();
    const result = await new BootDevice([catalog([device('shutdown')])], booter).execute({ device: NAME });

    expect(result).toEqual({
      device: { id: SERIAL, platform: 'android', name: NAME, state: 'booted', type: 'emulator' },
    });
    expect(booter.calls).toEqual([
      { method: 'start', name: NAME },
      { method: 'wait', name: NAME, address: SERIAL },
    ]);
  });

  it.each(['booted', 'offline'] as const)('only waits for a %s device, never starting a second instance', async (state) => {
    const booter = fakeBooter();
    const result = await new BootDevice([catalog([device(state)])], booter).execute({ device: NAME });

    expect(result).toMatchObject({ device: { id: SERIAL, state: 'booted' } });
    expect(booter.calls).toEqual([{ method: 'wait', name: NAME, address: SERIAL }]);
  });

  it('returns DEVICE_NOT_FOUND with a device_list hint for an unknown device', async () => {
    const booter = fakeBooter();
    const failure = await new BootDevice([catalog([device('shutdown')])], booter)
      .execute({ device: 'Other_AVD' })
      .catch((thrown: unknown) => thrown);

    expect(failure).toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(JSON.stringify({ ...(failure as object), message: (failure as Error).message })).toContain('device_list');
    expect(booter.calls).toEqual([]);
  });

  it('waits for a Running device with an unknown name under its Address', async () => {
    const booter = fakeBooter();
    const result = await new BootDevice([catalog([unnamed])], booter).execute({ device: SERIAL });

    expect(result).toEqual({
      device: { id: SERIAL, platform: 'android', name: SERIAL, state: 'booted', type: 'emulator' },
    });
    expect(booter.calls).toEqual([{ method: 'wait', name: SERIAL, address: SERIAL }]);
  });

  it.each(['COMMAND_TIMEOUT', 'COMMAND_FAILED'] as const)('carries %s from the booter with message and hint', async (code) => {
    const booter = fakeBooter({ waitError: new DomainError(code, 'boom', 'try again') });
    const boot = new BootDevice([catalog([device('booted')])], booter);

    await expect(boot.execute({ device: NAME })).rejects.toMatchObject({ code, message: 'boom', hint: 'try again' });
  });

  it('carries a start failure from the booter', async () => {
    const booter = fakeBooter({ startError: new DomainError('COMMAND_FAILED', 'emulator exited early') });
    await expect(new BootDevice([catalog([device('shutdown')])], booter).execute({ device: NAME })).rejects.toMatchObject({ code: 'COMMAND_FAILED', message: 'emulator exited early' });
  });

  it('refuses a Physical Device before any booter call', async () => {
    const booter = fakeBooter();

    await expect(new BootDevice([catalog([phone])], booter).execute({ device: '00008110-001A2B3C4D5E801E' })).rejects.toMatchObject({
      code: 'UNSUPPORTED_ON_PHYSICAL_DEVICE',
      message: expect.stringContaining('device_boot') as unknown,
      hint: expect.stringContaining('unlock it and plug it in by USB') as unknown,
    });
    expect(booter.calls).toEqual([]);
  });

  it.each(['booted', 'offline'] as const)('refuses a %s Remote Device before any booter call', async (state) => {
    const remote: Device = { ...(device(state) as RunningDevice), address: DeviceId.parse('10.0.0.5:5555'), remote: true };
    const booter = fakeBooter();

    await expect(new BootDevice([catalog([remote])], booter).execute({ device: '10.0.0.5:5555' })).rejects.toMatchObject({
      code: 'DEVICE_NOT_MANAGED',
      message: expect.stringContaining('not managed by this server') as unknown,
      hint: expect.stringContaining('docker/README.md') as unknown,
    });
    expect(booter.calls).toEqual([]);
  });

  it('still boots a local Device with the remote flag unset', async () => {
    const booter = fakeBooter();
    await new BootDevice([catalog([device('booted')])], booter).execute({ device: NAME });
    expect(booter.calls).toHaveLength(1);
  });

  it('carries a catalog failure and lets an unexpected throw propagate', async () => {
    const booter = fakeBooter();
    const missing = new BootDevice([catalog(new DomainError('ADB_NOT_FOUND', 'no adb'))], booter);
    const unexpected = new BootDevice([catalog(new Error('kaput'))], booter);

    await expect(missing.execute({ device: NAME })).rejects.toMatchObject({ code: 'ADB_NOT_FOUND' });
    await expect(unexpected.execute({ device: NAME })).rejects.toThrow('kaput');
  });

  it('passes the abort signal to the booter by identity', async () => {
    const controller = new AbortController();
    const booter = fakeBooter();
    await new BootDevice([catalog([device('booted')])], booter).execute({ device: NAME }, { signal: controller.signal });

    expect(booter.calls[0]).toMatchObject({ method: 'wait' });
    expect((booter.calls[0] as { signal?: AbortSignal }).signal).toBe(controller.signal);
  });
});
