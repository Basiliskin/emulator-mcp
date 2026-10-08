import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { PhoneTextTyper } from '../domain/input/phone-text-typer.js';
import type { TextTyper } from '../domain/input/text-typer.js';
import { DomainError } from '../domain/shared/errors.js';
import { TypeText } from './type-text.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeTyper(outcome?: Error): TextTyper & { calls: { address: string; text: string }[] } {
  const calls: { address: string; text: string }[] = [];
  return {
    calls,
    type(target, text) {
      calls.push({ address: target.address, text });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function fakePhoneTyper(): PhoneTextTyper & { calls: { address: string; text: string }[] } {
  const calls: { address: string; text: string }[] = [];
  return {
    calls,
    type(target, text) {
      calls.push({ address: target.address, text });
      return Promise.resolve();
    },
  };
}

function typeText(state: Device['state'], typer: TextTyper, phoneTyper: PhoneTextTyper = fakePhoneTyper()): TypeText {
  return new TypeText([catalog([device(state)])], typer, phoneTyper);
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

describe('TypeText', () => {
  it.each([NAME, SERIAL])('types on a booted device found by %s, passing its Address', async (id) => {
    const typer = fakeTyper();
    const result = await typeText('booted', typer).execute({ device: id, text: 'user@example.com' });

    expect(result).toEqual({ text: 'user@example.com' });
    expect(typer.calls).toEqual([{ address: SERIAL, text: 'user@example.com' }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never types', async () => {
    const typer = fakeTyper();
    await expect(typeText('shutdown', typer).execute({ device: NAME, text: 'hello' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED', hint: 'call device_boot first' });
    expect(typer.calls).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED first when the text is also invalid', async () => {
    const typer = fakeTyper();
    await expect(typeText('shutdown', typer).execute({ device: NAME, text: "it's" })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(typer.calls).toEqual([]);
  });

  it('rejects invalid text on a booted device without typing', async () => {
    const typer = fakeTyper();
    await expect(typeText('booted', typer).execute({ device: NAME, text: "it's" })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(typer.calls).toEqual([]);
  });

  it('rejects invalid device text with INVALID_ARGUMENT', async () => {
    const typer = fakeTyper();
    await expect(typeText('booted', typer).execute({ device: 'a;b', text: 'hello' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(typer.calls).toEqual([]);
  });

  it('returns DEVICE_NOT_FOUND for an unknown device', async () => {
    const typer = fakeTyper();
    await expect(typeText('booted', typer).execute({ device: 'Other_AVD', text: 'hello' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(typer.calls).toEqual([]);
  });

  it.each(['DEVICE_NOT_BOOTED', 'COMMAND_TIMEOUT', 'COMMAND_FAILED'] as const)('carries a %s DomainError from the typer unchanged', async (code) => {
    const typer = fakeTyper(new DomainError(code, 'm', 'h'));
    await expect(typeText('booted', typer).execute({ device: NAME, text: 'hello' })).rejects.toMatchObject({ code, message: 'm', hint: 'h' });
  });

  it('propagates an unexpected typer error unchanged', async () => {
    await expect(typeText('booted', fakeTyper(new Error('boom'))).execute({ device: NAME, text: 'hello' })).rejects.toThrow('boom');
  });

  describe('on a Physical Device', () => {
    function phoneTypeText(typer: TextTyper, phoneTyper: PhoneTextTyper): TypeText {
      return new TypeText([catalog([phone])], typer, phoneTyper);
    }

    it('rejects text with a quote on Android but accepts it for the phone', async () => {
      const typer = fakeTyper();
      await expect(typeText('booted', typer).execute({ device: NAME, text: "it's" })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

      const phoneTyper = fakePhoneTyper();
      await expect(phoneTypeText(typer, phoneTyper).execute({ device: PHONE_ID, text: "it's" })).resolves.toEqual({ text: "it's" });
      expect(phoneTyper.calls).toEqual([{ address: PHONE_ID, text: "it's" }]);
    });

    it('never reaches the Android typer', async () => {
      const typer = fakeTyper();
      await phoneTypeText(typer, fakePhoneTyper()).execute({ device: PHONE_ID, text: 'café 日本' });
      expect(typer.calls).toEqual([]);
    });

    it.each(['', 'a'.repeat(41)])('rejects %j without typing', async (text) => {
      const typer = fakeTyper();
      const phoneTyper = fakePhoneTyper();
      await expect(phoneTypeText(typer, phoneTyper).execute({ device: PHONE_ID, text })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
      expect(phoneTyper.calls).toEqual([]);
      expect(typer.calls).toEqual([]);
    });
  });
});
