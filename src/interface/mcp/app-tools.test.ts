import { describe, expect, it, vi } from 'vitest';
import { InstallApp } from '../../application/install-app.js';
import { AppId } from '../../domain/app/app-id.js';
import type { AppInstaller } from '../../domain/app/app-installer.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import { DeviceId } from '../../domain/device/device-id.js';
import type { DomainError } from '../../domain/shared/errors.js';
import { appTools } from './app-tools.js';

const PHONE_ID = '00008110-001A2B3C4D5E801E';
const catalog: DeviceCatalog = {
  listDevices: () =>
    Promise.resolve([
      { platform: 'ios', type: 'physical', name: undefined, displayName: 'Phone', address: DeviceId.parse(PHONE_ID), state: 'booted' },
    ]),
};

function definitions(installer: AppInstaller) {
  const unused = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const installAppFromStore = { execute: vi.fn((input: { device: string; app: string }) => Promise.resolve({ app: { id: AppId.parse(input.app === '6753717048' ? 'au.com.ocunecu.planker' : 'x.y') } })) };
  const tools = appTools({
    getAppInfo: { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app', installed: true } })) },
    launchApp: unused,
    terminateApp: unused,
    installApp: new InstallApp([catalog], installer),
    installAppFromStore,
    clearAppData: unused,
    uninstallApp: unused,
  });
  const byName = (name: string) => {
    const found = tools.find((tool) => tool.name === name);
    if (!found) throw new Error(`no ${name}`);
    return found;
  };
  return { byName, installAppFromStore };
}

describe('app_install_from_store', () => {
  const { byName, installAppFromStore } = definitions({ install: () => Promise.resolve() });
  const description = byName('app_install_from_store').description;

  it('tells the agent to have the person confirm on the phone before the call', () => {
    expect(description).toContain('Tell the person BEFORE calling that they must confirm the install on the phone');
    expect(description).toContain('never types a password and never taps a price or Buy');
  });

  it('says free apps only and that a priced app is refused', () => {
    expect(description).toContain('Free apps only: a priced or otherwise unrecognised offer is refused with APP_INSTALL_FAILED and nothing is tapped');
  });

  it('lists the errors and points Android to app_install with an .apk', () => {
    for (const code of ['INVALID_ARGUMENT', 'APP_INSTALL_FAILED', 'COMMAND_TIMEOUT', 'APPIUM_UNAVAILABLE', 'APP_CONTROL_FAILED', 'DEVICE_NOT_BOOTED']) {
      expect(description).toContain(code);
    }
    expect(description).toContain('Android uses app_install with an .apk instead');
  });

  it('passes the device and the store id to the use case and returns its answer', async () => {
    const result = await byName('app_install_from_store').run({ device: PHONE_ID, app: '6753717048' }, { signal: undefined });
    expect(result).toEqual({ app: { id: 'au.com.ocunecu.planker' } });
    expect(installAppFromStore.execute).toHaveBeenCalledWith({ device: PHONE_ID, app: '6753717048' });
  });
});

describe('app_install on the iPhone', () => {
  it('is still refused with UNSUPPORTED_ON_PHYSICAL_DEVICE and installs nothing', async () => {
    const installer = { install: vi.fn(() => Promise.resolve()) };
    const { byName } = definitions(installer);
    const failure = (await byName('app_install').run({ device: PHONE_ID, path: '/tmp/app.apk' }, { signal: undefined }).catch((error: unknown) => error)) as DomainError;
    expect(failure.code).toBe('UNSUPPORTED_ON_PHYSICAL_DEVICE');
    expect(installer.install).not.toHaveBeenCalled();
    expect(byName('app_install').description).toContain('app_install_from_store is the iPhone way');
  });
});
