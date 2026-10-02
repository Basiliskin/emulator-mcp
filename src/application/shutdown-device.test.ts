import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { DeviceStopper } from '../domain/device/device-stopper.js';
import type { Device, RunningDevice } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { ShutdownDevice } from './shutdown-device.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function unnamed(state: RunningDevice['state']): Device {
  return { platform: 'android', type: 'emulator', name: undefined, address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog & { calls: number } {
  return {
    calls: 0,
    listDevices() {
      this.calls += 1;
      return Promise.resolve(devices);
    },
  };
}

function fakeStopper(error?: Error): DeviceStopper & { calls: { name: string; address: string }[] } {
  const calls: { name: string; address: string }[] = [];
  return {
    calls,
    shutDown(target) {
      calls.push({ name: target.name, address: target.address });
      return error ? Promise.reject(error) : Promise.resolve();
    },
  };
}

const shutDownDto = { id: NAME, platform: 'android', name: NAME, state: 'shutdown', type: 'emulator' };

describe('ShutdownDevice', () => {
  it('stops a booted device found by name and returns it shut down with the AVD name as id', async () => {
    const stopper = fakeStopper();
    const result = await new ShutdownDevice([catalog([device('booted')])], stopper).execute({ device: NAME });

    expect(result).toEqual({ ok: true, device: shutDownDto });
    expect(stopper.calls).toEqual([{ name: NAME, address: SERIAL }]);
  });

  it('stops a booted device found by Address', async () => {
    const stopper = fakeStopper();
    const result = await new ShutdownDevice([catalog([device('booted')])], stopper).execute({ device: SERIAL });

    expect(result).toEqual({ ok: true, device: shutDownDto });
    expect(stopper.calls).toEqual([{ name: NAME, address: SERIAL }]);
  });

  it('stops an offline (mid-boot) device whose name is readable', async () => {
    const stopper = fakeStopper();
    const result = await new ShutdownDevice([catalog([device('offline')])], stopper).execute({ device: NAME });

    expect(result).toEqual({ ok: true, device: shutDownDto });
    expect(stopper.calls).toHaveLength(1);
  });

  it('returns a shut-down device as success without calling the stopper', async () => {
    const stopper = fakeStopper();
    const result = await new ShutdownDevice([catalog([device('shutdown')])], stopper).execute({ device: NAME });

    expect(result).toEqual({ ok: true, device: shutDownDto });
    expect(stopper.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const stopper = fakeStopper();
    const result = await new ShutdownDevice([catalog([device('booted')])], stopper).execute({ device: 'Other_AVD' });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_FOUND' } });
    expect(stopper.calls).toEqual([]);
  });

  it('turns a stopper timeout into a failure envelope with that code', async () => {
    const stopper = fakeStopper(new DomainError('COMMAND_TIMEOUT', 'did not stop', 'wait'));
    const result = await new ShutdownDevice([catalog([device('booted')])], stopper).execute({ device: NAME });

    expect(result).toMatchObject({ ok: false, error: { code: 'COMMAND_TIMEOUT' } });
  });

  it.each(['offline', 'booted'] as const)(
    'refuses a %s device whose name could not be read, with a retry hint and no stop',
    async (state) => {
      const stopper = fakeStopper();
      const result = await new ShutdownDevice([catalog([unnamed(state)])], stopper).execute({
        device: SERIAL,
      });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'COMMAND_FAILED',
          message: 'The name of emulator-5554 could not be read yet',
          hint: 'Retry once the device has finished booting, or call device_status first.',
        },
      });
      expect(stopper.calls).toEqual([]);
    },
  );
});
