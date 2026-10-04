import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import type { UrlOpener } from '../domain/url/url-opener.js';
import { OpenUrl } from './open-url.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

function fakeOpener(outcome?: Error): UrlOpener & { calls: { address: string; url: string }[] } {
  const calls: { address: string; url: string }[] = [];
  return {
    calls,
    open(target, url) {
      calls.push({ address: target.address, url });
      return outcome ? Promise.reject(outcome) : Promise.resolve();
    },
  };
}

function openUrl(state: Device['state'], opener: UrlOpener): OpenUrl {
  return new OpenUrl([catalog([device(state)])], opener);
}

describe('OpenUrl', () => {
  it.each([NAME, SERIAL])('opens the URL on a booted device found by %s, passing its Address', async (id) => {
    const opener = fakeOpener();
    const result = await openUrl('booted', opener).execute({ device: id, url: 'https://example.com/a?b=1#c' });

    expect(result).toEqual({ url: 'https://example.com/a?b=1#c' });
    expect(opener.calls).toEqual([{ address: SERIAL, url: 'https://example.com/a?b=1#c' }]);
  });

  it('refuses a shut-down device with DEVICE_NOT_BOOTED and never opens', async () => {
    const opener = fakeOpener();
    await expect(openUrl('shutdown', opener).execute({ device: NAME, url: 'https://example.com' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(opener.calls).toHaveLength(0);
  });

  it('reports DEVICE_NOT_FOUND first when the URL is also invalid', async () => {
    const opener = fakeOpener();
    await expect(openUrl('booted', opener).execute({ device: 'Other_AVD', url: '' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(opener.calls).toHaveLength(0);
  });

  it('reports DEVICE_NOT_BOOTED first when the URL is also invalid', async () => {
    const opener = fakeOpener();
    await expect(openUrl('shutdown', opener).execute({ device: NAME, url: '' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
  });

  it.each(['', '   ', 'café://x', 'a'.repeat(2049)])('rejects the invalid URL %j with INVALID_ARGUMENT without opening', async (url) => {
    const opener = fakeOpener();
    await expect(openUrl('booted', opener).execute({ device: NAME, url })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(opener.calls).toHaveLength(0);
  });

  it('rejects invalid device text with INVALID_ARGUMENT', async () => {
    const opener = fakeOpener();
    await expect(openUrl('booted', opener).execute({ device: 'a;b', url: 'https://example.com' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(opener.calls).toHaveLength(0);
  });

  it.each(['URL_NOT_HANDLED', 'DEVICE_NOT_BOOTED', 'COMMAND_TIMEOUT', 'COMMAND_FAILED'] as const)('carries a %s DomainError from the opener unchanged', async (code) => {
    const opener = fakeOpener(new DomainError(code, 'm', 'h'));
    await expect(openUrl('booted', opener).execute({ device: NAME, url: 'https://example.com' })).rejects.toMatchObject({ code, message: 'm', hint: 'h' });
  });

  it('propagates an unexpected opener error unchanged', async () => {
    await expect(openUrl('booted', fakeOpener(new Error('boom'))).execute({ device: NAME, url: 'https://example.com' })).rejects.toThrow('boom');
  });
});
