import { describe, expect, it } from 'vitest';
import type { AppDetails } from '../domain/app/app-details.js';
import type { AppInspector } from '../domain/app/app-inspector.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import { GetAppInfo } from './get-app-info.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';
const APP = 'com.android.settings';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeInspector(answer: AppDetails | undefined | Error): AppInspector & { calls: { address: string; app: string }[] } {
  const calls: { address: string; app: string }[] = [];
  return {
    calls,
    inspect(target, app) {
      calls.push({ address: target.address, app });
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
}

const DETAILS: AppDetails = { versionCode: 36, versionName: '16' };

function getAppInfo(state: Device['state'], inspector: AppInspector): GetAppInfo {
  return new GetAppInfo([catalog([device(state)])], inspector);
}

describe('GetAppInfo', () => {
  it('reports an installed app on a booted device found by name, asking the inspector by Address', async () => {
    const inspector = fakeInspector(DETAILS);
    const result = await getAppInfo('booted', inspector).execute({ device: NAME, appId: APP });

    expect(result).toStrictEqual({ app: { id: APP, installed: true, versionCode: 36, versionName: '16' } });
    expect(inspector.calls).toEqual([{ address: SERIAL, app: APP }]);
  });

  it('reports a missing app as a success answer with installed false', async () => {
    const inspector = fakeInspector(undefined);
    const result = await getAppInfo('booted', inspector).execute({ device: SERIAL, appId: 'com.example.notinstalled' });

    expect(result).toStrictEqual({ app: { id: 'com.example.notinstalled', installed: false } });
    expect(inspector.calls).toEqual([{ address: SERIAL, app: 'com.example.notinstalled' }]);
  });

  it('leaves versionName out for an installed app that declares none', async () => {
    const result = await getAppInfo('booted', fakeInspector({ versionCode: 0 })).execute({ device: NAME, appId: APP });

    expect(result).toStrictEqual({ app: { id: APP, installed: true, versionCode: 0 } });
  });

  it('pins the Android installed-app answer to the exact JSON it had before versionCode became optional', async () => {
    const result = await getAppInfo('booted', fakeInspector(DETAILS)).execute({ device: NAME, appId: APP });

    expect(JSON.stringify(result)).toBe('{"app":{"id":"com.android.settings","installed":true,"versionCode":36,"versionName":"16"}}');
  });

  it('leaves the versionCode key out when the inspector reports none', async () => {
    const result = await getAppInfo('booted', fakeInspector({})).execute({ device: NAME, appId: APP });

    expect(result).toStrictEqual({ app: { id: APP, installed: true } });
    expect('versionCode' in result.app).toBe(false);
  });

  it('propagates DEVICE_NOT_BOOTED from the inspector unchanged', async () => {
    const error = new DomainError('DEVICE_NOT_BOOTED', 'Device emulator-5554 has not finished booting');
    await expect(getAppInfo('booted', fakeInspector(error)).execute({ device: NAME, appId: APP })).rejects.toBe(error);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const inspector = fakeInspector(DETAILS);
    await expect(getAppInfo('booted', inspector).execute({ device: 'Other_AVD', appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(inspector.calls).toEqual([]);
  });

  it('refuses a device that is not booted and never asks the inspector', async () => {
    const inspector = fakeInspector(DETAILS);
    await expect(getAppInfo('shutdown', inspector).execute({ device: NAME, appId: APP })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(inspector.calls).toEqual([]);
  });

  it('rejects an invalid app identifier on a booted device without asking the inspector', async () => {
    const inspector = fakeInspector(DETAILS);
    await expect(getAppInfo('booted', inspector).execute({ device: NAME, appId: 'a;b' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(inspector.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the app identifier is also invalid', async () => {
    const inspector = fakeInspector(DETAILS);
    await expect(getAppInfo('shutdown', inspector).execute({ device: NAME, appId: 'a;b' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(inspector.calls).toEqual([]);
  });

  it('propagates an inspector DomainError with its code and message', async () => {
    const inspector = fakeInspector(new DomainError('COMMAND_TIMEOUT', 'pm path did not finish'));
    await expect(getAppInfo('booted', inspector).execute({ device: NAME, appId: APP })).rejects.toMatchObject({ code: 'COMMAND_TIMEOUT', message: 'pm path did not finish' });
  });

  it('propagates an unexpected inspector error unchanged', async () => {
    const inspector = fakeInspector(new Error('boom'));
    await expect(getAppInfo('booted', inspector).execute({ device: NAME, appId: APP })).rejects.toThrow('boom');
  });
});
