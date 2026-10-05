import { describe, expect, it } from 'vitest';
import type { AppLauncher } from '../domain/app/app-launcher.js';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import type { DeviceConnector } from '../domain/device/device-connector.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { RunningDevice } from '../domain/device/device.js';
import type { ScreenTapper } from '../domain/input/screen-tapper.js';
import type { PixelSize } from '../domain/screen/max-width.js';
import type { ScreenCapturer } from '../domain/screen/screen-capturer.js';
import type { ScreenshotShrinker } from '../domain/screen/screenshot-shrinker.js';
import type { ScreenshotStore } from '../domain/screen/screenshot-store.js';
import { DomainError } from '../domain/shared/errors.js';
import { ConnectDevice } from './connect-device.js';
import { toDeviceDto } from './device-dto.js';
import { LaunchApp } from './launch-app.js';
import { TakeScreenshot } from './take-screenshot.js';
import { TapScreen } from './tap-screen.js';

const ADDRESS = '10.0.0.5:5555';
const remoteDevice: RunningDevice = {
  platform: 'android',
  type: 'emulator',
  name: DeviceId.parse('Dataset_Pixel'),
  address: DeviceId.parse(ADDRESS),
  state: 'booted',
  remote: true,
};

function fakeConnector(outcome: RunningDevice | Error = remoteDevice): DeviceConnector & { calls: { host: string; port: number }[] } {
  const calls: { host: string; port: number }[] = [];
  return {
    calls,
    connect(host, port) {
      calls.push({ host, port });
      return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);
    },
  };
}

async function failure(promise: Promise<unknown>): Promise<DomainError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('expected a DomainError');
}

describe('ConnectDevice', () => {
  it('returns the Remote Device with its Name and host:port Address', async () => {
    const result = await new ConnectDevice(fakeConnector()).execute({ host: '10.0.0.5', port: 5555 });

    expect(result).toEqual({ device: toDeviceDto(remoteDevice) });
    expect(result.device).toEqual({
      id: ADDRESS,
      platform: 'android',
      name: 'Dataset_Pixel',
      state: 'booted',
      type: 'emulator',
      remote: true,
    });
  });

  it('shows the Address as the name when the Name could not be read', async () => {
    const nameless: RunningDevice = { ...remoteDevice, name: undefined };
    const result = await new ConnectDevice(fakeConnector(nameless)).execute({ host: '10.0.0.5', port: '5555' });

    expect(result.device).toMatchObject({ id: ADDRESS, name: ADDRESS, remote: true });
  });

  it('returns the same Device when called again', async () => {
    const connector = fakeConnector();
    const connect = new ConnectDevice(connector);
    const first = await connect.execute({ host: '10.0.0.5', port: 5555 });
    const second = await connect.execute({ host: '10.0.0.5', port: 5555 });

    expect(second).toEqual(first);
    expect(connector.calls).toHaveLength(2);
  });

  it.each([
    { host: '', port: 5555, code: 'host' },
    { host: '-oProxyCommand', port: 5555, code: 'host' },
    { host: 'a;b', port: 5555, code: 'host' },
    { host: '10.0.0.5', port: 0, code: 'port' },
    { host: '10.0.0.5', port: 65536, code: 'port' },
    { host: '10.0.0.5', port: '5555abc', code: 'port' },
  ])('rejects host $host port $port as INVALID_ARGUMENT before reaching the connector', async ({ host, port }) => {
    const connector = fakeConnector();
    const error = await failure(new ConnectDevice(connector).execute({ host, port }));

    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.hint).not.toBe('');
    expect(connector.calls).toEqual([]);
  });

  it.each(['DEVICE_UNREACHABLE', 'COMMAND_TIMEOUT'] as const)('passes a %s error through with its message and hint', async (code) => {
    const original = new DomainError(code, 'no answer', 'check the host');
    const error = await failure(new ConnectDevice(fakeConnector(original)).execute({ host: '10.0.0.5', port: 5555 }));

    expect(error).toBe(original);
  });
});

describe('screen, UI and app use cases on a Remote Device', () => {
  const catalog: DeviceCatalog = { listDevices: () => Promise.resolve([remoteDevice]) };
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  const SCREEN: PixelSize = { width: 1080, height: 2400 };

  it('takes a screenshot', async () => {
    const captured: string[] = [];
    const capturer: ScreenCapturer = {
      capture(target) {
        captured.push(target.address);
        return Promise.resolve(PNG);
      },
    };
    const store: ScreenshotStore = { save: () => Promise.resolve({ path: '/shots/a.png', sizeBytes: PNG.length }) };
    const shrinker: ScreenshotShrinker = { readSize: () => SCREEN, shrink: () => Promise.resolve(PNG) };

    const result = await new TakeScreenshot([catalog], capturer, store, shrinker).execute({ device: ADDRESS });

    expect(result.screenshot.path).toBe('/shots/a.png');
    expect(captured).toEqual([ADDRESS]);
  });

  it('taps the screen', async () => {
    const taps: string[] = [];
    const tapper: ScreenTapper = {
      tap(target) {
        taps.push(target.address);
        return Promise.resolve();
      },
    };

    await new TapScreen([catalog], tapper).execute({
      device: 'Dataset_Pixel',
      x: 10,
      y: 20,
      imageWidth: 1080,
      imageHeight: 2400,
      screenWidth: 1080,
      screenHeight: 2400,
    });

    expect(taps).toEqual([ADDRESS]);
  });

  it('launches an app', async () => {
    const launched: string[] = [];
    const launcher: AppLauncher = {
      launch(target, app) {
        launched.push(`${target.address} ${app}`);
        return Promise.resolve();
      },
    };

    await new LaunchApp([catalog], launcher).execute({ device: ADDRESS, appId: 'com.android.settings' });

    expect(launched).toEqual([`${ADDRESS} com.android.settings`]);
  });
});
