import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { GetDeviceStatus } from './get-device-status.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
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
      device: {
        id: state === 'shutdown' ? NAME : SERIAL,
        platform: 'android',
        name: NAME,
        state,
        type: 'emulator',
      },
    });
  });

  it('returns DEVICE_NOT_FOUND with a device_list hint for an unknown device', async () => {
    const failure = await new GetDeviceStatus([catalog([device('booted')])])
      .execute({ device: 'Other_AVD' })
      .catch((thrown: unknown) => thrown);

    expect(failure).toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(failure).toHaveProperty('hint', expect.stringContaining('device_list'));
  });

  it('carries ADB_NOT_FOUND from the catalog', async () => {
    const status = new GetDeviceStatus([catalog(new DomainError('ADB_NOT_FOUND', 'no adb'))]);

    await expect(status.execute({ device: NAME })).rejects.toMatchObject({ code: 'ADB_NOT_FOUND' });
  });

  describe('with a Physical Device', () => {
    const UDID = '00008110-001A2B3C4D5E801E';
    const phone: Device = {
      platform: 'ios',
      type: 'physical',
      name: undefined,
      displayName: 'Sergey Phone',
      address: DeviceId.parse(UDID),
      state: 'booted',
    };

    it('finds the phone by UDID in the second catalog and reports it booted', async () => {
      const result = await new GetDeviceStatus([catalog([device('booted')]), catalog([phone])]).execute({ device: UDID });

      expect(result).toEqual({
        device: { id: UDID, platform: 'ios', name: 'Sergey Phone', state: 'booted', type: 'physical' },
      });
    });

    it('does not find the phone by its display name', async () => {
      await expect(new GetDeviceStatus([catalog([phone])]).execute({ device: 'Sergey Phone' })).rejects.toBeInstanceOf(
        DomainError,
      );
    });
  });
});
