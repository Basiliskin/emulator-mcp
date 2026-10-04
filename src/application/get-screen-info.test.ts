import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { ForegroundApp, ForegroundAppReader } from '../domain/screen/foreground-app-reader.js';
import { screenSignalOf } from '../domain/screen/screen-signal.js';
import { DomainError } from '../domain/shared/errors.js';
import type { UiTree } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { GetScreenInfo } from './get-screen-info.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

const catalog = (devices: Device[]): DeviceCatalog => ({ listDevices: () => Promise.resolve(devices) });

const tree: UiTree = {
  screenSize: { width: 1080, height: 2400 },
  elements: [
    { bounds: { left: 0, top: 210, right: 420, bottom: 336 }, text: 'Tap me', type: 'android.widget.Button', id: 'com.example:id/tap' },
  ],
};

const app = { package: 'com.example.testapp', activity: 'com.example.testapp.MainActivity' };

function setup(foreground: ForegroundApp | Error = app, treeResult: UiTree | Error = tree, state: Device['state'] = 'booted') {
  const calls: string[] = [];
  const foregroundAppReader: ForegroundAppReader = {
    read() {
      calls.push('foreground');
      return foreground instanceof Error ? Promise.reject(foreground) : Promise.resolve(foreground);
    },
  };
  const uiTreeReader: UiTreeReader = {
    read() {
      calls.push('tree');
      return treeResult instanceof Error ? Promise.reject(treeResult) : Promise.resolve(treeResult);
    },
  };
  return { calls, useCase: new GetScreenInfo([catalog([device(state)])], uiTreeReader, foregroundAppReader) };
}

describe('GetScreenInfo.execute', () => {
  it('returns the foreground app and the Screen Signal of the tree', async () => {
    const { useCase } = setup();
    expect(await useCase.execute({ device: SERIAL })).toEqual({ ...app, screen_signal: screenSignalOf(tree) });
  });

  it('returns null package and activity with the Screen Signal when there is no usable foreground window', async () => {
    const { useCase } = setup(null);
    const result = await useCase.execute({ device: SERIAL });
    expect(result).toEqual({ package: null, activity: null, screen_signal: screenSignalOf(tree) });
    expect(result.screen_signal).not.toBe('');
  });

  it('reports an unknown Device as DEVICE_NOT_FOUND without reading', async () => {
    const { useCase, calls } = setup();
    await expect(useCase.execute({ device: 'emulator-5999' })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(calls).toEqual([]);
  });

  it('reports a Device that is not running as DEVICE_NOT_BOOTED without reading', async () => {
    const { useCase, calls } = setup(app, tree, 'shutdown');
    await expect(useCase.execute({ device: NAME })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(calls).toEqual([]);
  });

  it('propagates UI_DUMP_FAILED from the tree read', async () => {
    const { useCase } = setup(app, new DomainError('UI_DUMP_FAILED', 'no tree', 'try again'));
    await expect(useCase.execute({ device: SERIAL })).rejects.toMatchObject({ code: 'UI_DUMP_FAILED' });
  });

  it('propagates DEVICE_NOT_BOOTED from the foreground read without reading the tree', async () => {
    const { useCase, calls } = setup(new DomainError('DEVICE_NOT_BOOTED', 'booting', 'wait'));
    await expect(useCase.execute({ device: SERIAL })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(calls).toEqual(['foreground']);
  });
});
