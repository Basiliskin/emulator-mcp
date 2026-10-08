import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { PermissionSetter } from '../domain/permission/permission-setter.js';
import { DomainError } from '../domain/shared/errors.js';
import { SetPermission } from './set-permission.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';
const APP = 'com.example.testapp.permission';
const PERMISSION = 'android.permission.CAMERA';

interface Call {
  address: string;
  app: string;
  permission: string;
  action: string;
}

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeSetter(outcome?: Error): PermissionSetter & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    set(target, app, permission, action) {
      calls.push({ address: target.address, app, permission, action });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function setPermission(state: Device['state'], setter: PermissionSetter): SetPermission {
  return new SetPermission([catalog([device(state)])], setter);
}

const valid = { device: NAME, appId: APP, permission: PERMISSION, action: 'grant' };

const phone: Device = {
  platform: 'ios',
  type: 'physical',
  name: undefined,
  displayName: 'Sergey Phone',
  address: DeviceId.parse('00008110-001A2B3C4D5E801E'),
  state: 'booted',
};
const PHONE_ID = '00008110-001A2B3C4D5E801E';

describe('SetPermission', () => {
  it.each([NAME, SERIAL])('sets a permission on a booted device found by %s, passing its Address', async (id) => {
    const setter = fakeSetter();
    const result = await setPermission('booted', setter).execute({ ...valid, device: id });

    expect(result).toEqual({ app: { id: APP }, permission: PERMISSION, action: 'grant' });
    expect(setter.calls).toEqual([{ address: SERIAL, app: APP, permission: PERMISSION, action: 'grant' }]);
  });

  it('passes revoke through', async () => {
    const setter = fakeSetter();
    await expect(setPermission('booted', setter).execute({ ...valid, action: 'revoke' })).resolves.toEqual({
      app: { id: APP },
      permission: PERMISSION,
      action: 'revoke',
    });
    expect(setter.calls).toEqual([{ address: SERIAL, app: APP, permission: PERMISSION, action: 'revoke' }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never calls the setter', async () => {
    const setter = fakeSetter();
    await expect(setPermission('shutdown', setter).execute(valid)).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', hint: 'call device_boot first' });
    expect(setter.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the permission is also invalid', async () => {
    const setter = fakeSetter();
    await expect(setPermission('shutdown', setter).execute({ ...valid, permission: 'a;b' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(setter.calls).toEqual([]);
  });

  it('rejects invalid device text with INVALID_ARGUMENT', async () => {
    const setter = fakeSetter();
    await expect(setPermission('booted', setter).execute({ ...valid, device: 'a;b' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(setter.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const setter = fakeSetter();
    await expect(setPermission('booted', setter).execute({ ...valid, device: 'Other_AVD' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(setter.calls).toEqual([]);
  });

  it.each([
    ['empty', ''],
    ['bare name', 'settings'],
    ['semicolon', 'com.example.app;reboot'],
    ['newline', 'com.example.app\nreboot'],
    ['command substitution', 'com.example.$(id)'],
  ])('rejects an invalid appId (%s) without calling the setter', async (_name, appId) => {
    const setter = fakeSetter();
    await expect(setPermission('booted', setter).execute({ ...valid, appId })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(setter.calls).toEqual([]);
  });

  it.each([
    ['empty', ''],
    ['bare name', 'CAMERA'],
    ['space', 'android.permission.CA MERA'],
    ['single quote', "android.permission.CA'MERA"],
    ['double quote', 'android.permission.CA"MERA'],
    ['backslash', 'android.permission.CA\\MERA'],
    ['dollar', 'android.permission.CA$MERA'],
    ['command substitution', 'android.permission.CA$(id)'],
    ['backtick', 'android.permission.CA`id`'],
    ['semicolon', 'android.permission.CAMERA;reboot'],
    ['ampersand', 'android.permission.CAMERA&reboot'],
    ['pipe', 'android.permission.CAMERA|reboot'],
    ['newline', 'android.permission.CAMERA\nreboot'],
    ['redirect', 'android.permission.CAMERA>x'],
    ['parenthesis', 'android.permission.CA(MERA'],
    ['glob', 'android.permission.*'],
    ['hash', 'android.permission.CA#MERA'],
    ['exclamation mark', 'android.permission.CA!MERA'],
    ['percent', 'android.permission.CA%MERA'],
    ['non-ASCII', 'android.permission.CÄMERA'],
  ])('rejects an invalid permission (%s) without calling the setter', async (_name, permission) => {
    const setter = fakeSetter();
    await expect(setPermission('booted', setter).execute({ ...valid, permission })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(setter.calls).toEqual([]);
  });

  it.each([
    ['empty', ''],
    ['wrong case', 'GRANT'],
    ['other word', 'allow'],
    ['command', 'grant;revoke'],
  ])('rejects an invalid action (%s) without calling the setter', async (_name, action) => {
    const setter = fakeSetter();
    await expect(setPermission('booted', setter).execute({ ...valid, action })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(setter.calls).toEqual([]);
  });

  it.each(['DEVICE_NOT_BOOTED', 'COMMAND_TIMEOUT', 'COMMAND_FAILED', 'APP_NOT_INSTALLED'] as const)('carries a %s DomainError from the setter unchanged', async (code) => {
    const setter = fakeSetter(new DomainError(code, 'm', 'h'));
    await expect(setPermission('booted', setter).execute(valid)).rejects.toMatchObject({ code, message: 'm', hint: 'h' });
  });

  it('propagates an unexpected setter error unchanged', async () => {
    await expect(setPermission('booted', fakeSetter(new Error('boom'))).execute(valid)).rejects.toThrow('boom');
  });

  it('refuses a Physical Device before parsing the permission, and never sets', async () => {
    const setter = fakeSetter();
    await expect(new SetPermission([catalog([phone])], setter).execute({ ...valid, device: PHONE_ID, permission: 'a;b' })).rejects.toMatchObject({ code: 'UNSUPPORTED_ON_PHYSICAL_DEVICE' });
    expect(setter.calls).toEqual([]);
  });
});
