import { describe, expect, it } from 'vitest';
import type { DeviceCatalog } from '../domain/device/device-catalog.js';
import { DeviceId } from '../domain/device/device-id.js';
import type { Device } from '../domain/device/device.js';
import type { ScreenTapper } from '../domain/input/screen-tapper.js';
import { DomainError } from '../domain/shared/errors.js';
import type { UiElement, UiTree } from '../domain/ui/ui-tree.js';
import type { UiTreeReader } from '../domain/ui/ui-tree-reader.js';
import { TapElement } from './tap-element.js';

const NAME = 'Medium_Phone_API_36.1';
const SERIAL = 'emulator-5554';

function device(state: Device['state']): Device {
  if (state === 'shutdown') return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), state };
  return { platform: 'android', type: 'emulator', name: DeviceId.parse(NAME), address: DeviceId.parse(SERIAL), state };
}

function catalog(devices: Device[]): DeviceCatalog {
  return { listDevices: () => Promise.resolve(devices) };
}

const tapMe: UiElement = { bounds: { left: 0, top: 210, right: 420, bottom: 336 }, text: 'Tap me', type: 'android.widget.Button', id: '' };
const rowA: UiElement = { bounds: { left: 0, top: 400, right: 500, bottom: 500 }, text: 'A', type: 'android.widget.TextView', id: 'android:id/title' };
const rowB: UiElement = { bounds: { left: 0, top: 500, right: 500, bottom: 600 }, text: 'B', type: 'android.widget.TextView', id: 'android:id/title' };
const flat: UiElement = { bounds: { left: 221, top: 294, right: 350, bottom: 145 }, text: 'Modes', type: 'android.widget.TextView', id: 'android:id/summary' };

const tree: UiTree = { screenSize: { width: 1080, height: 2400 }, elements: [tapMe, rowA, rowB, flat] };

interface Harness {
  readonly log: string[];
  readonly taps: { address: string; x: number; y: number }[];
  readonly useCase: TapElement;
}

function harness(devices: Device[] = [device('booted')], read: UiTree | Error = tree, tapFailure?: Error): Harness {
  const log: string[] = [];
  const taps: Harness['taps'] = [];
  const reader: UiTreeReader = {
    read() {
      log.push('read');
      return read instanceof Error ? Promise.reject(read) : Promise.resolve(read);
    },
  };
  const tapper: ScreenTapper = {
    tap(target, point) {
      log.push('tap');
      taps.push({ address: target.address, x: point.x, y: point.y });
      return tapFailure === undefined ? Promise.resolve() : Promise.reject(tapFailure);
    },
  };
  return { log, taps, useCase: new TapElement([catalog(devices)], reader, tapper) };
}

describe('TapElement', () => {
  it('reads once, then taps the centre of the single Match and returns it', async () => {
    const h = harness();
    const result = await h.useCase.execute({ device: SERIAL, text: 'Tap me' });

    expect(result).toEqual({ element: tapMe, screenPoint: { x: 210, y: 273 } });
    expect(h.log).toEqual(['read', 'tap']);
    expect(h.taps).toEqual([{ address: SERIAL, x: 210, y: 273 }]);
  });

  it('finds the Device by name and matches by text plus id', async () => {
    const h = harness();
    const result = await h.useCase.execute({ device: NAME, text: 'B', id: 'android:id/title' });

    expect(result.element).toEqual(rowB);
    expect(h.taps).toEqual([{ address: SERIAL, x: 250, y: 550 }]);
  });

  it('takes a fresh read on every call', async () => {
    const h = harness();
    await h.useCase.execute({ device: SERIAL, text: 'Tap me' });
    await h.useCase.execute({ device: SERIAL, text: 'Tap me' });

    expect(h.log).toEqual(['read', 'tap', 'read', 'tap']);
  });

  it('reports DEVICE_NOT_FOUND first when the Selector is also invalid, with nothing called', async () => {
    const h = harness([]);

    await expect(h.useCase.execute({ device: SERIAL })).rejects.toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    expect(h.log).toEqual([]);
  });

  it('reports DEVICE_NOT_BOOTED with nothing called', async () => {
    const h = harness([device('shutdown')]);

    await expect(h.useCase.execute({ device: NAME, text: 'Tap me' })).rejects.toMatchObject({ code: 'DEVICE_NOT_BOOTED' });
    expect(h.log).toEqual([]);
  });

  it('refuses an invalid Selector before any read or tap', async () => {
    const h = harness();

    await expect(h.useCase.execute({ device: SERIAL, text: '' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(h.log).toEqual([]);
  });

  it.each([
    ['zero Matches', { text: 'Missing' }, 'ELEMENT_NOT_FOUND'],
    ['several Matches', { id: 'android:id/title' }, 'ELEMENT_NOT_UNIQUE'],
    ['an untappable Match', { text: 'Modes' }, 'ELEMENT_NOT_FOUND'],
  ])('refuses %s after one read and taps nothing', async (_label, selector, code) => {
    const h = harness();

    await expect(h.useCase.execute({ device: SERIAL, ...selector })).rejects.toMatchObject({ code });
    expect(h.log).toEqual(['read']);
    expect(h.taps).toEqual([]);
  });

  it('keeps UI_DUMP_FAILED and taps nothing when the read fails', async () => {
    const h = harness([device('booted')], new DomainError('UI_DUMP_FAILED', 'dump failed', 'try again'));

    await expect(h.useCase.execute({ device: SERIAL, text: 'Tap me' })).rejects.toMatchObject({ code: 'UI_DUMP_FAILED', hint: 'try again' });
    expect(h.log).toEqual(['read']);
  });

  it('keeps COMMAND_FAILED when the tap fails', async () => {
    const h = harness([device('booted')], tree, new DomainError('COMMAND_FAILED', 'input tap failed'));

    await expect(h.useCase.execute({ device: SERIAL, text: 'Tap me' })).rejects.toMatchObject({ code: 'COMMAND_FAILED' });
    expect(h.log).toEqual(['read', 'tap']);
  });
});
