import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { GetDeviceStatus } from './get-device-status.js';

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

function catalog(devices: Device[] | Error): DeviceCatalog {
  return {
    listDevices: () => (devices instanceof Error ? Promise.reject(devices) : Promise.resolve(devices)),
  };
}

describe('GetDeviceStatus', () => {
  it.each(['booted', 'offline', 'shutdown'] as const)('passes the %s state through unchanged', async (state) => {
    const result = await new GetDeviceStatus([catalog([device(state)])]).execute({ device: NAME });

    expect(result).toEqual({
      ok: true,
      device: {
        id: state === 'shutdown' ? NAME : SERIAL,
        platform: 'android',
        name: NAME,
        state,
        type: 'emulator',
      },
    });
  });

  it('finds a running device by adb serial', async () => {
    const result = await new GetDeviceStatus([catalog([device('booted')])]).execute({ device: SERIAL });

    expect(result).toMatchObject({ ok: true, device: { name: NAME, id: SERIAL, state: 'booted' } });
  });

  it('returns DEVICE_NOT_FOUND with a device_list hint for an unknown device', async () => {
    const result = await new GetDeviceStatus([catalog([device('booted')])]).execute({ device: 'Other_AVD' });

    expect(result).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_FOUND' } });
    expect(JSON.stringify(result)).toContain('device_list');
  });

  it.each(['', '-wipe-data', 'a b'])('rejects %j as INVALID_ARGUMENT without calling the catalog', async (raw) => {
    let calls = 0;
    const spy: DeviceCatalog = {
      listDevices: () => {
        calls += 1;
        return Promise.resolve([device('booted')]);
      },
    };

    const result = await new GetDeviceStatus([spy]).execute({ device: raw });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_ARGUMENT' } });
    expect(calls).toBe(0);
  });

  it('carries ADB_NOT_FOUND from the catalog', async () => {
    const result = await new GetDeviceStatus([catalog(new DomainError('ADB_NOT_FOUND', 'no adb'))]).execute({
      device: NAME,
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'ADB_NOT_FOUND' } });
  });
});
