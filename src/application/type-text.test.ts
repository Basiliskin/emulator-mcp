import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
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

function typeText(state: Device['state'], typer: TextTyper): TypeText {
  return new TypeText([catalog([device(state)])], typer);
}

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
});
