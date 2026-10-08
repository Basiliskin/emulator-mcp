import { describe, expect, it } from 'vitest';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device, RunningDevice } from '../domain/device/device.js';
import { toDeviceDto } from './device-dto.js';

const UDID = '00008110-001A2B3C4D5E801E';
const phone: RunningDevice = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse(UDID),
  state: 'booted',
};

describe('toDeviceDto', () => {
  it('reports a Physical Device with its display name and UDID', () => {
    expect(toDeviceDto(phone)).toEqual({ id: UDID, platform: 'ios', name: 'Sergey Phone', state: 'booted', type: 'physical' });
  });

  it('falls back to the UDID when the phone has no display name', () => {
    expect(toDeviceDto({ ...phone, displayName: undefined }).name).toBe(UDID);
  });

  it('leaves emulator and Remote Device output unchanged', () => {
    const emulator: Device = {
      platform: 'android',
      type: 'emulator',
      name: DeviceId.parse('Pixel_8'),
      address: DeviceId.parse('emulator-5554'),
      state: 'booted',
    };
    expect(toDeviceDto(emulator)).toEqual({ id: 'emulator-5554', platform: 'android', name: 'Pixel_8', state: 'booted', type: 'emulator' });
    expect(toDeviceDto({ ...emulator, remote: true })).toMatchObject({ remote: true });
    expect(toDeviceDto({ ...emulator, remote: true })).not.toHaveProperty('displayName');
  });
});
