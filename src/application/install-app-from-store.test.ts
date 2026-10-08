import { describe, expect, it } from 'vitest';
import { AppId } from '../domain/app/app-id.js';
import type { StoreAppInstaller } from '../domain/app/store-app-installer.js';
import type { StoreAppReference } from '../domain/app/store-app-reference.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { InstallAppFromStore } from './install-app-from-store.js';

const PHONE_ID = '00008110-001A2B3C4D5E801E';
const SERIAL = 'emulator-5554';
const NAME = 'Medium_Phone_API_36.1';
const LINK = 'https://apps.apple.com/us/app/plank/id6753717048';

const phone: Device = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse(PHONE_ID),
  state: 'booted',
};
const emulator: Device = { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state: 'booted' };
const stoppedPhone: Device = { ...phone, state: 'offline' };

const catalog = (devices: Device[]): DeviceCatalog => ({ listDevices: () => Promise.resolve(devices) });

function fakeInstaller(outcome?: Error): StoreAppInstaller & { calls: { address: string; reference: StoreAppReference }[] } {
  const calls: { address: string; reference: StoreAppReference }[] = [];
  return {
    calls,
    install(device, reference) {
      calls.push({ address: device.address, reference });
      return outcome ? Promise.reject(outcome) : Promise.resolve(AppId.parse('au.com.ocunecu.planker'));
    },
  };
}

const useCase = (devices: Device[], installer: StoreAppInstaller): InstallAppFromStore =>
  new InstallAppFromStore([catalog(devices)], installer);

describe('InstallAppFromStore', () => {
  it('returns the installer bundle id for a booted iPhone and passes its address and the parsed reference', async () => {
    const installer = fakeInstaller();
    const result = await useCase([phone], installer).execute({ device: PHONE_ID, app: LINK });

    expect(result).toEqual({ app: { id: 'au.com.ocunecu.planker' } });
    expect(installer.calls).toEqual([
      { address: PHONE_ID, reference: { id: '6753717048', pageUrl: 'itms-apps://apps.apple.com/app/id6753717048' } },
    ]);
  });

  it('refuses an Android device with a pointer to app_install and never calls the installer', async () => {
    const installer = fakeInstaller();
    const error = (await useCase([emulator], installer).execute({ device: NAME, app: LINK }).catch((e: unknown) => e)) as DomainError;

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.message).toContain('physical iPhone');
    expect(error.hint).toContain('app_install');
    expect(installer.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device and never installs', async () => {
    const installer = fakeInstaller();
    await expect(useCase([phone], installer).execute({ device: 'Other', app: LINK })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(installer.calls).toEqual([]);
  });

  it('refuses a phone that is not running with DEVICE_NOT_BOOTED and never installs', async () => {
    const installer = fakeInstaller();
    await expect(useCase([stoppedPhone], installer).execute({ device: PHONE_ID, app: LINK })).rejects.toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
    });
    expect(installer.calls).toEqual([]);
  });

  it('rejects an invalid app reference on a booted iPhone without installing', async () => {
    const installer = fakeInstaller();
    await expect(useCase([phone], installer).execute({ device: PHONE_ID, app: 'plank' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(installer.calls).toEqual([]);
  });

  it('reports the device problem first when the reference is also invalid', async () => {
    const installer = fakeInstaller();
    await expect(useCase([stoppedPhone], installer).execute({ device: PHONE_ID, app: 'plank' })).rejects.toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
    });
    expect(installer.calls).toEqual([]);
  });

  it('carries code, message and hint of an installer DomainError unchanged', async () => {
    const failure = new DomainError('APPIUM_UNAVAILABLE', 'Appium did not answer', 'Start Appium');
    const error = (await useCase([phone], fakeInstaller(failure)).execute({ device: PHONE_ID, app: LINK }).catch((e: unknown) => e)) as DomainError;
    expect(error).toBe(failure);
  });
});
