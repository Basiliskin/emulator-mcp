import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { KeyPresser } from '../domain/input/key-presser.js';
import { KEY_NAMES, PHYSICAL_DEVICE_KEY_NAMES, isOnPhysicalDevice } from '../domain/input/key.js';
import { DomainError } from '../domain/shared/errors.js';
import { PressKey } from './press-key.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakePresser(outcome?: Error): KeyPresser & { calls: { address: string; key: string }[] } {
  const calls: { address: string; key: string }[] = [];
  return {
    calls,
    press(target, key) {
      calls.push({ address: target.address, key });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function pressKey(state: Device['state'], presser: KeyPresser): PressKey {
  return new PressKey([catalog([device(state)])], presser);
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

describe('PressKey', () => {
  it.each([NAME, SERIAL])('presses on a booted device found by %s, passing its Address', async (id) => {
    const presser = fakePresser();
    const result = await pressKey('booted', presser).execute({ device: id, key: 'home' });

    expect(result).toEqual({ key: 'home' });
    expect(presser.calls).toEqual([{ address: SERIAL, key: 'home' }]);
  });

  it.each(KEY_NAMES)('presses %s', async (key) => {
    const presser = fakePresser();
    await expect(pressKey('booted', presser).execute({ device: NAME, key })).resolves.toEqual({ key });
    expect(presser.calls).toEqual([{ address: SERIAL, key }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never presses', async () => {
    const presser = fakePresser();
    await expect(pressKey('shutdown', presser).execute({ device: NAME, key: 'home' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', hint: 'call device_boot first' });
    expect(presser.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the key is also invalid', async () => {
    const presser = fakePresser();
    await expect(pressKey('shutdown', presser).execute({ device: NAME, key: 'menu' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(presser.calls).toEqual([]);
  });

  it('rejects an invalid key on a booted device without pressing', async () => {
    const presser = fakePresser();
    await expect(pressKey('booted', presser).execute({ device: NAME, key: 'menu' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(presser.calls).toEqual([]);
  });

  it('rejects invalid device text with INVALID_ARGUMENT', async () => {
    const presser = fakePresser();
    await expect(pressKey('booted', presser).execute({ device: 'a;b', key: 'home' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(presser.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const presser = fakePresser();
    await expect(pressKey('booted', presser).execute({ device: 'Other_AVD', key: 'home' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(presser.calls).toEqual([]);
  });

  it.each(['DEVICE_NOT_BOOTED', 'COMMAND_TIMEOUT', 'COMMAND_FAILED'] as const)('carries a %s DomainError from the presser unchanged', async (code) => {
    const presser = fakePresser(new DomainError(code, 'm', 'h'));
    await expect(pressKey('booted', presser).execute({ device: NAME, key: 'home' })).rejects.toMatchObject({ code, message: 'm', hint: 'h' });
  });

  it('propagates an unexpected presser error unchanged', async () => {
    await expect(pressKey('booted', fakePresser(new Error('boom'))).execute({ device: NAME, key: 'home' })).rejects.toThrow('boom');
  });

  it.each(PHYSICAL_DEVICE_KEY_NAMES)('sends %s on a Physical Device to the presser', async (key) => {
    const presser = fakePresser();
    await expect(new PressKey([catalog([phone])], presser).execute({ device: PHONE_ID, key })).resolves.toEqual({ key });
    expect(presser.calls).toEqual([{ address: PHONE_ID, key }]);
  });

  it.each(KEY_NAMES.filter((key) => !isOnPhysicalDevice(key)))('refuses %s on a Physical Device without pressing, naming the Keys it has', async (key) => {
    const presser = fakePresser();
    await expect(new PressKey([catalog([phone])], presser).execute({ device: PHONE_ID, key })).rejects.toMatchObject({
      code: 'UNSUPPORTED_ON_PHYSICAL_DEVICE',
      hint: expect.stringContaining(PHYSICAL_DEVICE_KEY_NAMES.join(', ')) as unknown,
    });
    expect(presser.calls).toEqual([]);
  });

  it('still rejects an invalid key on a Physical Device with INVALID_ARGUMENT', async () => {
    const presser = fakePresser();
    await expect(new PressKey([catalog([phone])], presser).execute({ device: PHONE_ID, key: 'menu' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});
