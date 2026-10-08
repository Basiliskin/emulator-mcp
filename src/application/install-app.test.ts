import { describe, expect, it } from 'vitest';
import type { AppInstaller } from '../domain/app/app-installer.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { InstallApp } from './install-app.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';
const FILE = '/Users/me/app/build/app-debug.apk';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeInstaller(outcome?: Error): AppInstaller & { calls: { address: string; file: string }[] } {
  const calls: { address: string; file: string }[] = [];
  return {
    calls,
    install(target, file) {
      calls.push({ address: target.address, file });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function installApp(state: Device['state'], installer: AppInstaller): InstallApp {
  return new InstallApp([catalog([device(state)])], installer);
}

const phone: Device = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
  state: 'booted',
};
const PHONE_ID = '00008110-001A2B3C4D5E801E';

describe('InstallApp', () => {
  it.each([NAME, SERIAL])('installs on a booted device found by %s, passing its Address and the file', async (id) => {
    const installer = fakeInstaller();
    const result = await installApp('booted', installer).execute({ device: id, path: FILE });

    expect(result).toEqual({ app: { file: FILE } });
    expect(installer.calls).toEqual([{ address: SERIAL, file: FILE }]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device and never installs', async () => {
    const installer = fakeInstaller();
    await expect(installApp('booted', installer).execute({ device: 'Other_AVD', path: FILE })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(installer.calls).toEqual([]);
  });

  it.each(['shutdown', 'offline'] as const)('refuses a %s device with DEVICE_NOT_BOOTED and never installs', async (state) => {
    const installer = fakeInstaller();
    await expect(installApp(state, installer).execute({ device: NAME, path: FILE })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(installer.calls).toEqual([]);
  });

  it.each(['app.apk', '/tmp/app.zip'])('rejects the invalid path %s on a booted device without installing', async (path) => {
    const installer = fakeInstaller();
    await expect(installApp('booted', installer).execute({ device: NAME, path })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(installer.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the path is also invalid', async () => {
    const installer = fakeInstaller();
    await expect(installApp('shutdown', installer).execute({ device: NAME, path: 'app.apk' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(installer.calls).toEqual([]);
  });

  it('carries code, message and hint of an installer DomainError unchanged', async () => {
    const installer = fakeInstaller(new DomainError('COMMAND_FAILED', 'adb install exited with code 1', 'try again'));
    await expect(installApp('booted', installer).execute({ device: NAME, path: FILE })).rejects.toMatchObject({ code: 'COMMAND_FAILED', message: 'adb install exited with code 1', hint: 'try again' });
  });

  it('propagates an unexpected installer error unchanged', async () => {
    await expect(installApp('booted', fakeInstaller(new Error('boom'))).execute({ device: NAME, path: FILE })).rejects.toThrow('boom');
  });

  it('refuses a Physical Device before parsing the path, and never installs', async () => {
    const installer = fakeInstaller();
    await expect(new InstallApp([catalog([phone])], installer).execute({ device: PHONE_ID, path: 'app.apk' })).rejects.toMatchObject({ code: 'UNSUPPORTED_ON_PHYSICAL_DEVICE' });
    expect(installer.calls).toEqual([]);
  });
});
