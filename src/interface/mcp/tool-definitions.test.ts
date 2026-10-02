import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { DeviceDto } from '../../application/device-dto.js';
import { appTools } from './app-tools.js';
import { deviceTools } from './device-tools.js';
import type { ToolDefinition } from './tool-definition.js';

const device: DeviceDto = { id: 'Pixel_9', platform: 'android', name: 'Pixel_9', state: 'booted', type: 'emulator' };

function realDefinitions() {
  const listDevices = { execute: vi.fn(() => Promise.resolve({ devices: [device] })) };
  const bootDevice = { execute: vi.fn(() => Promise.resolve({ device })) };
  const getDeviceStatus = { execute: vi.fn(() => Promise.resolve({ device })) };
  const shutdownDevice = { execute: vi.fn(() => Promise.resolve({ device })) };
  const getAppInfo = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app', installed: true } })) };
  const launchApp = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const terminateApp = { execute: vi.fn(() => Promise.resolve({ app: { id: 'com.example.app' } })) };
  const definitions = [
    ...deviceTools({ listDevices, bootDevice, getDeviceStatus, shutdownDevice }),
    ...appTools({ getAppInfo, launchApp, terminateApp }),
  ];
  return { definitions, bootDevice, getAppInfo };
}

function byName(definitions: ToolDefinition[], name: string): ToolDefinition {
  const found = definitions.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no definition named ${name}`);
  return found;
}

function requiredArguments(definition: ToolDefinition): string[] {
  const properties = z.toJSONSchema(z.object(definition.inputShape)).required ?? [];
  return [...properties];
}

describe('Tool definitions', () => {
  it('lists the seven Tools in the order agents see them', () => {
    expect(realDefinitions().definitions.map((definition) => definition.name)).toEqual([
      'device_list',
      'device_boot',
      'device_status',
      'device_shutdown',
      'app_info',
      'app_launch',
      'app_terminate',
    ]);
  });

  it('requires no argument for device_list, device for the lifecycle Tools, and device and appId for the app Tools', () => {
    const { definitions } = realDefinitions();
    expect(requiredArguments(byName(definitions, 'device_list'))).toEqual([]);
    for (const name of ['device_boot', 'device_status', 'device_shutdown']) {
      expect(requiredArguments(byName(definitions, name))).toEqual(['device']);
    }
    for (const name of ['app_info', 'app_launch', 'app_terminate']) {
      expect(requiredArguments(byName(definitions, name))).toEqual(['device', 'appId']);
    }
  });

  it.each([
    ['device_list', ['adb serial', 'AVD name', 'stays the same across boot']],
    ['device_boot', ['120 s', 'a second emulator', 'booted device']],
    ['device_status', ['adb reports the device', 'only device_boot waits']],
    ['device_shutdown', ['already shut down', '`shutdown`']],
    ['app_info', ['installed: false', 'DEVICE_NOT_BOOTED', 'device_boot']],
    ['app_launch', ['APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED', 'device_boot']],
    ['app_terminate', ['not installed', 'DEVICE_NOT_BOOTED', 'device_boot']],
  ])('describes %s with its key phrases', (name, phrases) => {
    const description = byName(realDefinitions().definitions, name).description;
    for (const phrase of phrases) expect(description).toContain(phrase);
  });

  it('passes the cancellation signal to device_boot only through its context', async () => {
    const { definitions, bootDevice } = realDefinitions();
    const controller = new AbortController();
    await byName(definitions, 'device_boot').run({ device: 'Pixel_9' }, { signal: controller.signal });
    expect(bootDevice.execute).toHaveBeenCalledWith({ device: 'Pixel_9' }, { signal: controller.signal });
  });

  it('hands an app Tool its device and appId', async () => {
    const { definitions, getAppInfo } = realDefinitions();
    await byName(definitions, 'app_info').run({ device: 'Pixel_9', appId: 'com.example.app' }, { signal: undefined });
    expect(getAppInfo.execute).toHaveBeenCalledWith({ device: 'Pixel_9', appId: 'com.example.app' });
  });
});
