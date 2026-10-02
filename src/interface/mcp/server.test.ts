import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BootDevice } from '../../application/boot-device.js';
import type { DeviceDto } from '../../application/device-dto.js';
import type { GetAppInfo } from '../../application/get-app-info.js';
import type { GetDeviceStatus } from '../../application/get-device-status.js';
import type { LaunchApp } from '../../application/launch-app.js';
import type { TerminateApp } from '../../application/terminate-app.js';
import { ListDevices } from '../../application/list-devices.js';
import type { ShutdownDevice } from '../../application/shutdown-device.js';
import { ok, toFailure, type ToolResult } from '../../application/tool-result.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { DomainError } from '../../domain/shared/errors.js';
import { createServer } from './server.js';

let client: Client | undefined;

const pixel: DeviceDto = { id: 'emulator-5554', platform: 'android', name: 'Pixel_9', state: 'booted', type: 'emulator' };

type LifecycleResult = Promise<ToolResult<{ device: DeviceDto }>>;

const unused = (): LifecycleResult => Promise.reject(new Error('not expected'));

type AppInfoInput = { device: string; appId: string };
type AppInfoResult = ReturnType<GetAppInfo['execute']>;

const unusedAppInfo = (): AppInfoResult => Promise.reject(new Error('not expected'));

type AppLaunchResult = ReturnType<LaunchApp['execute']>;

const unusedAppLaunch = (): AppLaunchResult => Promise.reject(new Error('not expected'));

type AppTerminateResult = ReturnType<TerminateApp['execute']>;

const unusedAppTerminate = (): AppTerminateResult => Promise.reject(new Error('not expected'));

async function connect(
  catalog: DeviceCatalog,
  lifecycle: {
    boot?: (input: { device: string }, options?: { signal?: AbortSignal | undefined }) => LifecycleResult;
    status?: (input: { device: string }) => LifecycleResult;
    shutdown?: (input: { device: string }) => LifecycleResult;
    appInfo?: (input: AppInfoInput) => AppInfoResult;
    appLaunch?: (input: AppInfoInput) => AppLaunchResult;
    appTerminate?: (input: AppInfoInput) => AppTerminateResult;
  } = {},
): Promise<Client> {
  const server = createServer({
    listDevices: new ListDevices([catalog]),
    bootDevice: { execute: lifecycle.boot ?? unused } as unknown as BootDevice,
    getDeviceStatus: { execute: lifecycle.status ?? unused } as unknown as GetDeviceStatus,
    shutdownDevice: { execute: lifecycle.shutdown ?? unused } as unknown as ShutdownDevice,
    getAppInfo: { execute: lifecycle.appInfo ?? unusedAppInfo } as unknown as GetAppInfo,
    launchApp: { execute: lifecycle.appLaunch ?? unusedAppLaunch } as unknown as LaunchApp,
    terminateApp: { execute: lifecycle.appTerminate ?? unusedAppTerminate } as unknown as TerminateApp,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): unknown {
  const [first] = result.content as { type: string; text: string }[];
  return JSON.parse(first?.text ?? 'null');
}

afterEach(async () => {
  await client?.close();
  client = undefined;
});

describe('device_list MCP tool', () => {
  it('is listed by tools/list with the id rule in its description', async () => {
    const connected = await connect({ listDevices: () => Promise.resolve([]) });
    const { tools } = await connected.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      'device_list',
      'device_boot',
      'device_status',
      'device_shutdown',
      'app_info',
      'app_launch',
      'app_terminate',
    ]);
    expect(tools[0]?.description).toContain('adb serial');
    expect(tools[0]?.description).toContain('AVD name');
    expect(tools[0]?.description).toContain('stays the same across boot');
    expect(tools[0]?.inputSchema).toMatchObject({ type: 'object' });
    expect(tools[0]?.inputSchema.properties ?? {}).toEqual({});
  });

  it('returns the JSON envelope of the catalog devices', async () => {
    const connected = await connect({
      listDevices: () =>
        Promise.resolve([
          {
            platform: 'android',
            type: 'emulator',
            name: DeviceId.parse('Pixel_9'),
            address: DeviceId.parse('emulator-5554'),
            state: 'booted',
          },
        ]),
    });
    const result = await connected.callTool({ name: 'device_list', arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toEqual({
      ok: true,
      devices: [{ id: 'emulator-5554', platform: 'android', name: 'Pixel_9', state: 'booted', type: 'emulator' }],
    });
  });

  it('maps a catalog failure to isError with the error code', async () => {
    const connected = await connect({
      listDevices: () => Promise.reject(new DomainError('ADB_NOT_FOUND', 'adb missing', 'install platform-tools')),
    });
    const result = await connected.callTool({ name: 'device_list', arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatchObject({ ok: false, error: { code: 'ADB_NOT_FOUND', hint: 'install platform-tools' } });
  });
});

const noDevices: DeviceCatalog = { listDevices: () => Promise.resolve([]) };

const lifecycleKey = { device_boot: 'boot', device_status: 'status', device_shutdown: 'shutdown' } as const;

describe.each(['device_boot', 'device_status', 'device_shutdown'] as const)('%s MCP tool', (tool) => {
  const lifecycle = (run: (input: { device: string }) => LifecycleResult) => ({ [lifecycleKey[tool]]: run });

  it('declares a required string device argument', async () => {
    const connected = await connect(noDevices);
    const { tools } = await connected.listTools();
    const listed = tools.find((candidate) => candidate.name === tool);
    expect(listed?.inputSchema).toMatchObject({
      type: 'object',
      properties: { device: { type: 'string' } },
      required: ['device'],
    });
  });

  it('returns the JSON envelope with the device', async () => {
    const run = vi.fn<(input: { device: string }) => LifecycleResult>(() => Promise.resolve(ok({ device: pixel })));
    const connected = await connect(noDevices, lifecycle(run));
    const result = await connected.callTool({ name: tool, arguments: { device: 'Pixel_9' } });
    expect(result.isError).toBeFalsy();
    expect(run.mock.calls[0]?.[0]).toEqual({ device: 'Pixel_9' });
    expect(textOf(result)).toEqual({ ok: true, device: pixel });
  });

  it('maps a failure to isError with the error code', async () => {
    const run = vi.fn<(input: { device: string }) => LifecycleResult>(() =>
      Promise.resolve(toFailure(new DomainError('DEVICE_NOT_FOUND', 'no such device', 'run device_list'))),
    );
    const connected = await connect(noDevices, lifecycle(run));
    const result = await connected.callTool({ name: tool, arguments: { device: 'Nope' } });
    expect(result.isError).toBe(true);
    expect(run.mock.calls[0]?.[0]).toEqual({ device: 'Nope' });
    expect(textOf(result)).toMatchObject({
      ok: false,
      error: { code: 'DEVICE_NOT_FOUND', message: 'no such device', hint: 'run device_list' },
    });
  });

  it.each([{}, { device: 5 }])('rejects arguments %j with the SDK plain-text validation error', async (args) => {
    const run = vi.fn(unused);
    const connected = await connect(noDevices, lifecycle(run));
    const result = await connected.callTool({ name: tool, arguments: args });
    expect(result.isError).toBe(true);
    const [first] = result.content as { type: string; text: string }[];
    expect(first?.text).toContain('Input validation error');
    expect(run).not.toHaveBeenCalled();
  });
});

describe('app_info MCP tool', () => {
  const settings = { device: 'Pixel_9', appId: 'com.android.settings' };

  it('declares exactly two required string arguments and says what it returns', async () => {
    const connected = await connect(noDevices);
    const { tools } = await connected.listTools();
    const listed = tools.find((candidate) => candidate.name === 'app_info');
    expect(listed?.inputSchema).toMatchObject({
      type: 'object',
      properties: { device: { type: 'string' }, appId: { type: 'string' } },
    });
    expect(Object.keys(listed?.inputSchema.properties ?? {})).toEqual(['device', 'appId']);
    expect(listed?.inputSchema.required).toEqual(['device', 'appId']);
    expect(listed?.description).toContain('installed: false');
    expect(listed?.description).toContain('DEVICE_NOT_BOOTED');
    expect(listed?.description).toContain('device_boot');
  });

  it.each([true, false])('returns the JSON envelope with installed %s', async (installed) => {
    const stubbed = ok({ app: { id: settings.appId, installed } });
    const run = vi.fn<(input: AppInfoInput) => AppInfoResult>(() => Promise.resolve(stubbed));
    const connected = await connect(noDevices, { appInfo: run });
    const result = await connected.callTool({ name: 'app_info', arguments: settings });
    expect(result.isError).toBeFalsy();
    expect(run.mock.calls).toEqual([[settings]]);
    expect(textOf(result)).toEqual(stubbed);
  });

  it('maps a failure to isError with the full error envelope and no stack trace', async () => {
    const stubbed = toFailure(new DomainError('DEVICE_NOT_BOOTED', 'Device Pixel_9 is not running', 'call device_boot first'));
    const run = vi.fn<(input: AppInfoInput) => AppInfoResult>(() => Promise.resolve(stubbed));
    const connected = await connect(noDevices, { appInfo: run });
    const result = await connected.callTool({ name: 'app_info', arguments: settings });
    expect(result.isError).toBe(true);
    expect(run.mock.calls).toEqual([[settings]]);
    expect(textOf(result)).toEqual(stubbed);
    const [first] = result.content as { type: string; text: string }[];
    expect(first?.text).not.toMatch(/\bat .+:\d+:\d+/);
    expect(first?.text).not.toContain('Error:');
    expect(first?.text).not.toContain('"stack"');
  });

  it('returns an unexpected throwable as COMMAND_FAILED without its stack trace', async () => {
    const run = vi.fn<(input: AppInfoInput) => AppInfoResult>(() => Promise.resolve(toFailure(new Error('boom'))));
    const connected = await connect(noDevices, { appInfo: run });
    const result = await connected.callTool({ name: 'app_info', arguments: settings });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'boom' } });
    const [first] = result.content as { type: string; text: string }[];
    expect(first?.text).not.toMatch(/\bat .+:\d+:\d+/);
  });

  it.each([{}, { device: 'Pixel_9' }, { appId: 'com.android.settings' }, { device: 'Pixel_9', appId: 5 }])(
    'rejects arguments %j with the SDK plain-text validation error',
    async (args) => {
      const run = vi.fn(unusedAppInfo);
      const connected = await connect(noDevices, { appInfo: run });
      const result = await connected.callTool({ name: 'app_info', arguments: args });
      expect(result.isError).toBe(true);
      const [first] = result.content as { type: string; text: string }[];
      expect(first?.text).toContain('Input validation error');
      expect(run).not.toHaveBeenCalled();
    },
  );
});

describe('app_launch MCP tool', () => {
  const settings = { device: 'Pixel_9', appId: 'com.android.settings' };

  it('declares exactly two required string arguments and names its errors', async () => {
    const connected = await connect(noDevices);
    const { tools } = await connected.listTools();
    const listed = tools.find((candidate) => candidate.name === 'app_launch');
    expect(listed?.inputSchema).toMatchObject({
      type: 'object',
      properties: { device: { type: 'string' }, appId: { type: 'string' } },
    });
    expect(Object.keys(listed?.inputSchema.properties ?? {})).toEqual(['device', 'appId']);
    expect(listed?.inputSchema.required).toEqual(['device', 'appId']);
    expect(listed?.description).toContain('APP_NOT_INSTALLED');
    expect(listed?.description).toContain('DEVICE_NOT_BOOTED');
    expect(listed?.description).toContain('device_boot');
  });

  it('returns the JSON envelope of a launched app', async () => {
    const stubbed = ok({ app: { id: settings.appId } });
    const run = vi.fn<(input: AppInfoInput) => AppLaunchResult>(() => Promise.resolve(stubbed));
    const connected = await connect(noDevices, { appLaunch: run });
    const result = await connected.callTool({ name: 'app_launch', arguments: settings });
    expect(result.isError).toBeFalsy();
    expect(run.mock.calls).toEqual([[settings]]);
    expect(textOf(result)).toEqual(stubbed);
  });

  it('maps a failure to isError with the full error envelope and no stack trace', async () => {
    const stubbed = toFailure(new DomainError('APP_NOT_INSTALLED', 'App x is not installed', 'check with app_info'));
    const run = vi.fn<(input: AppInfoInput) => AppLaunchResult>(() => Promise.resolve(stubbed));
    const connected = await connect(noDevices, { appLaunch: run });
    const result = await connected.callTool({ name: 'app_launch', arguments: settings });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toEqual(stubbed);
    const [first] = result.content as { type: string; text: string }[];
    expect(first?.text).not.toMatch(/\bat .+:\d+:\d+/);
    expect(first?.text).not.toContain('"stack"');
  });

  it('returns an unexpected throwable as COMMAND_FAILED without its stack trace', async () => {
    const run = vi.fn<(input: AppInfoInput) => AppLaunchResult>(() => Promise.resolve(toFailure(new Error('boom'))));
    const connected = await connect(noDevices, { appLaunch: run });
    const result = await connected.callTool({ name: 'app_launch', arguments: settings });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'boom' } });
  });

  it.each([{}, { device: 'Pixel_9' }, { appId: 'com.android.settings' }, { device: 'Pixel_9', appId: 5 }])(
    'rejects arguments %j with the SDK plain-text validation error',
    async (args) => {
      const run = vi.fn(unusedAppLaunch);
      const connected = await connect(noDevices, { appLaunch: run });
      const result = await connected.callTool({ name: 'app_launch', arguments: args });
      expect(result.isError).toBe(true);
      const [first] = result.content as { type: string; text: string }[];
      expect(first?.text).toContain('Input validation error');
      expect(run).not.toHaveBeenCalled();
    },
  );
});

describe('app_terminate MCP tool', () => {
  const settings = { device: 'Pixel_9', appId: 'com.android.settings' };

  it('declares exactly two required string arguments and names its errors', async () => {
    const connected = await connect(noDevices);
    const { tools } = await connected.listTools();
    const listed = tools.find((candidate) => candidate.name === 'app_terminate');
    expect(listed?.inputSchema).toMatchObject({
      type: 'object',
      properties: { device: { type: 'string' }, appId: { type: 'string' } },
    });
    expect(Object.keys(listed?.inputSchema.properties ?? {})).toEqual(['device', 'appId']);
    expect(listed?.inputSchema.required).toEqual(['device', 'appId']);
    expect(listed?.description).toContain('not installed');
    expect(listed?.description).toContain('DEVICE_NOT_BOOTED');
    expect(listed?.description).toContain('device_boot');
  });

  it('returns the JSON envelope of a terminated app', async () => {
    const stubbed = ok({ app: { id: settings.appId } });
    const run = vi.fn<(input: AppInfoInput) => AppTerminateResult>(() => Promise.resolve(stubbed));
    const connected = await connect(noDevices, { appTerminate: run });
    const result = await connected.callTool({ name: 'app_terminate', arguments: settings });
    expect(result.isError).toBeFalsy();
    expect(run.mock.calls).toEqual([[settings]]);
    expect(textOf(result)).toEqual(stubbed);
  });

  it('maps a failure to isError with the full error envelope and no stack trace', async () => {
    const stubbed = toFailure(new DomainError('DEVICE_NOT_BOOTED', 'Device x is not running', 'call device_boot'));
    const run = vi.fn<(input: AppInfoInput) => AppTerminateResult>(() => Promise.resolve(stubbed));
    const connected = await connect(noDevices, { appTerminate: run });
    const result = await connected.callTool({ name: 'app_terminate', arguments: settings });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toEqual(stubbed);
    const [first] = result.content as { type: string; text: string }[];
    expect(first?.text).not.toMatch(/\bat .+:\d+:\d+/);
    expect(first?.text).not.toContain('"stack"');
  });

  it('returns an unexpected throwable as COMMAND_FAILED without its stack trace', async () => {
    const run = vi.fn<(input: AppInfoInput) => AppTerminateResult>(() => Promise.resolve(toFailure(new Error('boom'))));
    const connected = await connect(noDevices, { appTerminate: run });
    const result = await connected.callTool({ name: 'app_terminate', arguments: settings });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'boom' } });
  });

  it.each([{}, { device: 'Pixel_9' }, { appId: 'com.android.settings' }, { device: 'Pixel_9', appId: 5 }])(
    'rejects arguments %j with the SDK plain-text validation error',
    async (args) => {
      const run = vi.fn(unusedAppTerminate);
      const connected = await connect(noDevices, { appTerminate: run });
      const result = await connected.callTool({ name: 'app_terminate', arguments: args });
      expect(result.isError).toBe(true);
      const [first] = result.content as { type: string; text: string }[];
      expect(first?.text).toContain('Input validation error');
      expect(run).not.toHaveBeenCalled();
    },
  );
});

describe('device_boot cancellation', () => {
  it('passes an aborted signal to the use case when the request is cancelled', async () => {
    let seen: AbortSignal | undefined;
    let started!: () => void;
    const hasStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const connected = await connect(noDevices, {
      boot: (_input, options) => {
        seen = options?.signal;
        started();
        return new Promise((resolve) => {
          options?.signal?.addEventListener('abort', () => resolve(ok({ device: pixel })));
        });
      },
    });
    const controller = new AbortController();
    const pending = connected.callTool({ name: 'device_boot', arguments: { device: 'Pixel_9' } }, undefined, {
      signal: controller.signal,
    });
    pending.catch(() => undefined);
    await hasStarted;
    controller.abort();
    await expect(pending).rejects.toBeDefined();
    await vi.waitFor(() => expect(seen?.aborted).toBe(true));
  });
});
