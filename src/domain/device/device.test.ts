import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { DeviceId } from './device-id.js';
import {
  bootedAt,
  canTakeAppCommands,
  isNameKnown,
  isPhysical,
  isRemote,
  isRunning,
  shutDown,
  type Device,
  type NamedRunningDevice,
  type RunningDevice,
} from './device.js';

describe('DeviceId.parse', () => {
  it.each(['emulator-5554', '3F2A9C1E-5B7D-4E8A-9C3D-1A2B3C4D5E6F', 'Medium_Phone_API_36.1', 'host:5555'])(
    'accepts %s',
    (raw) => {
      expect(DeviceId.parse(raw)).toBe(raw);
    },
  );

  it.each([
    ['empty', ''],
    ['leading dash', '-s'],
    ['space', 'emulator 5554'],
    ['semicolon', 'a;b'],
    ['dollar', '$(whoami)'],
    ['trailing newline', 'emulator-5554\n'],
    ['embedded newline', 'abc\nrm'],
    ['non-ASCII letter', 'emulätor'],
  ])('rejects %s with INVALID_ARGUMENT', (_label, raw) => {
    expect(() => DeviceId.parse(raw)).toThrow(DomainError);
    try {
      DeviceId.parse(raw);
    } catch (error) {
      expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
    }
  });
});

const NAME = DeviceId.parse('Pixel_9');
const ADDRESS = DeviceId.parse('emulator-5554');
const OTHER_ADDRESS = DeviceId.parse('emulator-5556');
const kind = { platform: 'android', type: 'emulator' } as const;

const shutdownDevice: Device = { ...kind, name: NAME, state: 'shutdown' };
const offlineDevice: NamedRunningDevice = { ...kind, name: NAME, address: ADDRESS, state: 'offline' };
const bootedDevice: NamedRunningDevice = { ...kind, name: NAME, address: ADDRESS, state: 'booted' };
const unnamedDevice: RunningDevice = { ...kind, name: undefined, address: ADDRESS, state: 'offline' };

describe('Device rules', () => {
  it('treats a shut-down Device as not Running and unable to take app commands', () => {
    expect(isRunning(shutdownDevice)).toBe(false);
    expect(canTakeAppCommands(shutdownDevice)).toBe(false);
  });

  it('treats an offline Device as Running but unable to take app commands', () => {
    expect(isRunning(offlineDevice)).toBe(true);
    expect(canTakeAppCommands(offlineDevice)).toBe(false);
  });

  it('lets a booted Device take app commands', () => {
    expect(canTakeAppCommands(bootedDevice)).toBe(true);
  });

  it('reports the Name of a Running Device without one as unknown', () => {
    expect(isNameKnown(unnamedDevice)).toBe(false);
    expect(isNameKnown(offlineDevice)).toBe(true);
    expect(isNameKnown(shutdownDevice)).toBe(true);
  });

  it.each([
    ['shut-down', shutdownDevice],
    ['offline', offlineDevice],
  ])('boots a %s Device at the given Address keeping its Name', (_label, device) => {
    expect(bootedAt(device, OTHER_ADDRESS)).toEqual({ ...kind, name: NAME, address: OTHER_ADDRESS, state: 'booted' });
  });

  it('keeps an unknown Name unknown when booting', () => {
    expect(bootedAt(unnamedDevice, ADDRESS).name).toBeUndefined();
  });

  it('reports a Device as remote only when it is Running with the remote flag', () => {
    expect(isRemote({ ...bootedDevice, remote: true })).toBe(true);
    expect(isRemote(bootedDevice)).toBe(false);
    expect(isRemote(shutdownDevice)).toBe(false);
  });

  it('keeps the remote flag when a remote Device is booted again', () => {
    const remote: RunningDevice = { ...offlineDevice, remote: true };
    expect(bootedAt(remote, OTHER_ADDRESS)).toEqual({ ...kind, name: NAME, address: OTHER_ADDRESS, state: 'booted', remote: true });
    expect('remote' in bootedAt(offlineDevice, OTHER_ADDRESS)).toBe(false);
  });

  it('shuts a Device down by dropping its Address and keeping its Name', () => {
    const result = shutDown(bootedDevice);
    expect(result).toEqual({ ...kind, name: NAME, state: 'shutdown' });
    expect('address' in result).toBe(false);
  });
});

describe('isPhysical', () => {
  const phone: RunningDevice = {
    platform: 'ios',
    type: 'physical',
    name: undefined,
    displayName: 'Sergey Phone',
    address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
    state: 'booted',
  };

  it('is true only for type physical', () => {
    expect(isPhysical(phone)).toBe(true);
    expect(isPhysical({ ...phone, type: 'simulator' })).toBe(false);
    expect(isPhysical({ platform: 'android', type: 'emulator', name: DeviceId.parse('Pixel'), state: 'shutdown' })).toBe(false);
  });
});
