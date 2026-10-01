import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { ListDevices } from '../../application/list-devices.js';
import type { DeviceCatalog } from '../../domain/device/device-catalog.js';
import { DeviceId } from '../../domain/device/device-id.js';
import { DomainError } from '../../domain/shared/errors.js';
import { createServer } from './server.js';

let client: Client | undefined;

async function connect(catalog: DeviceCatalog): Promise<Client> {
  const server = createServer({ listDevices: new ListDevices([catalog]) });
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
    expect(tools.map((tool) => tool.name)).toEqual(['device_list']);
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
