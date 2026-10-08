import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import { DomainError } from '../domain/shared/errors.js';
import type { UiTree } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { DumpUi } from './dump-ui.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

const tree: UiTree = {
  screenSize: { width: 1080, height: 2400 },
  elements: [
    { bounds: { left: 0, top: 0, right: 1080, bottom: 2400 }, text: '', type: 'android.widget.FrameLayout', id: '' },
    { bounds: { left: 0, top: 210, right: 420, bottom: 336 }, text: 'Tap me', type: 'android.widget.Button', id: 'com.example:id/tap' },
  ],
};

function fakeReader(result: UiTree | Error = tree): UiTreeReader & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    read(target) {
      calls.push(target.address);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
  };
}

describe('DumpUi', () => {
  it('reads a booted device and returns exactly the screen size and elements', async () => {
    const reader = fakeReader({ ...tree, extra: 'dropped' } as UiTree);
    const result = await new DumpUi([catalog([device('booted')])], reader).execute({ device: SERIAL });

    expect(result).toEqual(tree);
    expect(Object.keys(result)).toEqual(['screenSize', 'elements']);
    expect(reader.calls).toEqual([SERIAL]);
  });

  it('leaves the focused and password flags out of every element', async () => {
    const flagged: UiTree = { ...tree, elements: tree.elements.map((element) => ({ ...element, focused: true, password: true })) };
    const result = await new DumpUi([catalog([device('booted')])], fakeReader(flagged)).execute({ device: SERIAL });

    expect(result).toEqual(tree);
    for (const element of result.elements) expect(Object.keys(element).sort()).toEqual(['bounds', 'id', 'text', 'type']);
  });

  it('finds a Device that only the second catalog lists and reads it', async () => {
    const reader = fakeReader();
    const phone: Device = { platform: 'ios', type: 'physical', name: undefined, displayName: 'Phone', address: DeviceId.parse('00008110-000C65C82132801E'), state: 'booted' };
    const result = await new DumpUi([catalog([device('booted')]), catalog([phone])], reader).execute({ device: phone.address });

    expect(result).toEqual(tree);
    expect(reader.calls).toEqual(['00008110-000C65C82132801E']);
  });

  it('reports an unknown Device as DEVICE_NOT_FOUND and never reads', async () => {
    const reader = fakeReader();
    await expect(new DumpUi([catalog([device('booted')])], reader).execute({ device: 'Other' })).rejects.toMatchObject({
      code: 'DEVICE_NOT_FOUND',
    });
    expect(reader.calls).toEqual([]);
  });

  it('refuses a Device that is not booted and never reads', async () => {
    const reader = fakeReader();
    await expect(new DumpUi([catalog([device('shutdown')])], reader).execute({ device: NAME })).rejects.toMatchObject({
      code: 'DEVICE_NOT_BOOTED',
      hint: 'call device_boot first',
    });
    expect(reader.calls).toEqual([]);
  });

  it('passes an error from the port through unchanged', async () => {
    const failure = new DomainError('UI_DUMP_FAILED', 'no tree', 'try again');
    await expect(new DumpUi([catalog([device('booted')])], fakeReader(failure)).execute({ device: SERIAL })).rejects.toBe(failure);
  });
});
