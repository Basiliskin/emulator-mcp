import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { ListDevices } from './list-devices.js';

const device = (address: string | undefined, name: string, state: Device['state'] = 'booted'): Device =>
  address === undefined || state === 'shutdown'
    ? { platform: 'android', type: 'emulator', name: DeviceId.parse(name), state: 'shutdown' }
    : { platform: 'android', type: 'emulator', name: DeviceId.parse(name), address: DeviceId.parse(address), state };

const unnamedDevice: Device = {
  platform: 'android',
  type: 'emulator',
  name: undefined,
  address: DeviceId.parse('emulator-5556'),
  state: 'offline',
};

const catalogOf = (...devices: Device[]): DeviceCatalog => ({ listDevices: () => Promise.resolve(devices) });
const failingCatalog = (error: Error): DeviceCatalog => ({
  listDevices: () => Promise.reject(error),
});

describe('ListDevices', () => {
  it('returns an empty list for no catalogs', async () => {
    expect(await new ListDevices([]).execute()).toEqual({ devices: [] });
  });

  it('returns an empty list for an empty catalog', async () => {
    expect(await new ListDevices([catalogOf()]).execute()).toEqual({ devices: [] });
  });

  it('merges catalogs in catalog order as plain JSON', async () => {
    const result = await new ListDevices([
      catalogOf(device('emulator-5554', 'Pixel')),
      catalogOf(device(undefined, 'Tablet', 'shutdown')),
    ]).execute();

    expect(JSON.parse(JSON.stringify(result))).toEqual({
      devices: [
        { id: 'emulator-5554', platform: 'android', name: 'Pixel', state: 'booted', type: 'emulator' },
        { id: 'Tablet', platform: 'android', name: 'Tablet', state: 'shutdown', type: 'emulator' },
      ],
    });
  });

  it('merges an emulator and a Physical Device in catalog order', async () => {
    const phone: Device = {
      platform: 'ios',
      type: 'physical',
      name: undefined,
      displayName: 'Sergey Phone',
      address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
      state: 'booted',
    };

    const result = await new ListDevices([catalogOf(device('emulator-5554', 'Pixel')), catalogOf(phone)]).execute();

    expect(result.devices.map((entry) => [entry.id, entry.name, entry.type])).toEqual([
      ['emulator-5554', 'Pixel', 'emulator'],
      ['00008110-001A2B3C4D5E801E', 'Sergey Phone', 'physical'],
    ]);
  });

  it('returns a Running device with an unknown name using its Address as id and name', async () => {
    const result = await new ListDevices([catalogOf(unnamedDevice)]).execute();

    expect(result).toEqual({
      devices: [{ id: 'emulator-5556', platform: 'android', name: 'emulator-5556', state: 'offline', type: 'emulator' }],
    });
  });

  it('keeps the DomainError code and hint from a failing catalog', async () => {
    const list = new ListDevices([failingCatalog(new DomainError('ADB_NOT_FOUND', 'no adb', 'install it'))]);
    await expect(list.execute()).rejects.toMatchObject({ code: 'ADB_NOT_FOUND', message: 'no adb', hint: 'install it' });
  });

  it('fails the whole call when one of two catalogs fails, whatever the order', async () => {
    const failing = failingCatalog(new DomainError('COMMAND_TIMEOUT', 'slow'));
    const working = catalogOf(device('emulator-5554', 'Pixel'));

    for (const catalogs of [[working, failing], [failing, working]]) {
      await expect(new ListDevices(catalogs).execute()).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT' });
    }
  });

  it('marks only a Remote Device with remote: true', async () => {
    const remote: Device = { ...unnamedDevice, address: DeviceId.parse('10.0.0.5:5555'), state: 'booted', remote: true };
    const result = await new ListDevices([catalogOf(device('emulator-5554', 'Pixel'), remote)]).execute();

    expect(result.devices[0]).not.toHaveProperty('remote');
    expect(result.devices[1]).toEqual({ id: '10.0.0.5:5555', platform: 'android', name: '10.0.0.5:5555', state: 'booted', type: 'emulator', remote: true });
  });
});
