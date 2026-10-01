import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BootDevice } from '../../application/boot-device.js';
import type { DeviceDto } from '../../application/device-dto.js';
import type { GetDeviceStatus } from '../../application/get-device-status.js';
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

async function connect(
  catalog: DeviceCatalog,
  lifecycle: {
    boot?: (input: { device: string }, options?: { signal?: AbortSignal | undefined }) => LifecycleResult;
    status?: (input: { device: string }) => LifecycleResult;
    shutdown?: (input: { device: string }) => LifecycleResult;
  } = {},
): Promise<Client> {
  const server = createServer({
    listDevices: new ListDevices([catalog]),
    bootDevice: { execute: lifecycle.boot ?? unused } as unknown as BootDevice,
    getDeviceStatus: { execute: lifecycle.status ?? unused } as unknown as GetDeviceStatus,
    shutdownDevice: { execute: lifecycle.shutdown ?? unused } as unknown as ShutdownDevice,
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
    expect(tools.map((tool) => tool.name)).toEqual(['device_list', 'device_boot', 'device_status', 'device_shutdown']);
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
          { id: DeviceId.parse('emulator-5554'), platform: 'android', name: 'Pixel_9', state: 'booted', type: 'emulator' },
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
