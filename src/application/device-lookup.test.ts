import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { lookUpBootedDevice, lookUpDevice, refuseOnPhysicalDevice } from './device-lookup.js';

const NAME = DeviceId.parse('Medium_Phone_API_36.1');
const ADDRESS = DeviceId.parse('emulator-5554');
const kind = { platform: 'android', type: 'emulator' } as const;

const shutdownDevice: Device = { ...kind, name: NAME, state: 'shutdown' };
const offlineDevice: Device = { ...kind, name: NAME, address: ADDRESS, state: 'offline' };
const bootedDevice: Device = { ...kind, name: NAME, address: ADDRESS, state: 'booted' };
const REMOTE_ADDRESS = DeviceId.parse('10.0.0.5:5555');
const remoteDevice: Device = { ...kind, name: NAME, address: REMOTE_ADDRESS, state: 'booted', remote: true };
const unnamedRemoteDevice: Device = { ...kind, name: undefined, address: REMOTE_ADDRESS, state: 'booted', remote: true };
const unnamedDevice: Device = { ...kind, name: undefined, address: ADDRESS, state: 'offline' };

function catalog(...devices: Device[]): DeviceCatalog & { calls: number } {
  return {
    calls: 0,
    listDevices() {
      this.calls += 1;
      return Promise.resolve(devices);
    },
  };
}

async function failure(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('expected a DomainError');
}

describe('lookUpDevice', () => {
  it.each(['', '-wipe-data', 'a b'])('rejects %j as INVALID_ARGUMENT with a hint and no catalog call', async (raw) => {
    const devices = catalog(bootedDevice);
    const error = await failure(lookUpDevice([devices], raw));

    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.message).toBe(`Invalid device id: ${JSON.stringify(raw)}`);
    expect(error.hint).toContain('device_list');
    expect(devices.calls).toBe(0);
  });

  it('reports DEVICE_NOT_FOUND with the device_list hint for an unknown device', async () => {
    const error = await failure(lookUpDevice([catalog(bootedDevice)], 'Other_AVD'));

    expect(error.code).toBe('DEVICE_NOT_FOUND');
    expect(error.message).toBe('No device named or addressed Other_AVD');
    expect(error.hint).toBe('Call device_list to see available devices.');
  });

  it('finds a Device by Name', async () => {
    expect(await lookUpDevice([catalog(bootedDevice)], NAME)).toBe(bootedDevice);
  });

  it('finds a Device by Address', async () => {
    expect(await lookUpDevice([catalog(bootedDevice)], ADDRESS)).toBe(bootedDevice);
  });

  it('finds a Device in the second catalog', async () => {
    expect(await lookUpDevice([catalog(), catalog(shutdownDevice)], NAME)).toBe(shutdownDevice);
  });

  it('finds a Device with an unknown Name by Address and by no Name', async () => {
    expect(await lookUpDevice([catalog(unnamedDevice)], ADDRESS)).toBe(unnamedDevice);
    expect((await failure(lookUpDevice([catalog(unnamedDevice)], NAME))).code).toBe('DEVICE_NOT_FOUND');
  });
});

describe('lookUpBootedDevice', () => {
  it.each([
    ['shut-down', shutdownDevice],
    ['offline', offlineDevice],
  ])('refuses a %s Device with DEVICE_NOT_BOOTED', async (_label, device) => {
    const error = await failure(lookUpBootedDevice([catalog(device)], NAME));

    expect(error.code).toBe('DEVICE_NOT_BOOTED');
    expect(error.message).toBe(`Device ${NAME} is not running`);
    expect(error.hint).toBe('call device_boot first');
  });

  it('names an offline Device with an unknown Name by its Address', async () => {
    const error = await failure(lookUpBootedDevice([catalog(unnamedDevice)], ADDRESS));

    expect(error.message).toBe(`Device ${ADDRESS} is not running`);
  });

  it('returns a Booted Device', async () => {
    expect(await lookUpBootedDevice([catalog(bootedDevice)], NAME)).toBe(bootedDevice);
  });
});

describe('Remote Device lookup', () => {
  it.each([NAME, REMOTE_ADDRESS])('finds a Remote Device by %s, with and without the Booted requirement', async (id) => {
    const devices = [catalog(remoteDevice)];

    expect(await lookUpDevice(devices, id)).toBe(remoteDevice);
    expect(await lookUpBootedDevice(devices, id)).toBe(remoteDevice);
  });

  it('finds a Remote Device whose Name is unknown by its Address, with and without the Booted requirement', async () => {
    const devices = [catalog(unnamedRemoteDevice)];

    expect(await lookUpDevice(devices, REMOTE_ADDRESS)).toBe(unnamedRemoteDevice);
    expect(await lookUpBootedDevice(devices, REMOTE_ADDRESS)).toBe(unnamedRemoteDevice);
  });

  it('still reports DEVICE_NOT_FOUND for an address no catalog lists', async () => {
    const error = await failure(lookUpDevice([catalog(remoteDevice)], '10.0.0.6:5555'));

    expect(error.code).toBe('DEVICE_NOT_FOUND');
  });
});

describe('refuseOnPhysicalDevice', () => {
  const physicalDevice: Device = {
    platform: 'ios',
    type: 'physical',
    name: undefined,
    displayName: 'Sergey Phone',
    address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
    state: 'booted',
  };

  it('throws for a Physical Device, naming the Tool and carrying the hint', () => {
    expect(() => refuseOnPhysicalDevice(physicalDevice, 'device_boot', 'use USB')).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_ON_PHYSICAL_DEVICE', message: 'device_boot does not work on 00008110-001A2B3C4D5E801E, a Physical Device', hint: 'use USB' }) as Error,
    );
  });

  it.each([bootedDevice, remoteDevice, shutdownDevice])('returns for an emulator or Remote Device', (device) => {
    expect(() => refuseOnPhysicalDevice(device, 'device_boot', 'x')).not.toThrow();
  });
});
