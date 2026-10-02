import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { DomainError } from '../../domain/shared/errors.js';
import { createServer } from './server.js';
import { defineTool, type ToolDefinition, type ToolRunContext } from './tool-definition.js';

let client: Client | undefined;

async function connect(...definitions: ToolDefinition[]): Promise<Client> {
  const server = createServer(definitions);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as { type: string; text: string }[];
  return first?.text ?? '';
}

function echo(run: (input: { device: string }, context: ToolRunContext) => Promise<object>) {
  return defineTool({
    name: 'echo_tool',
    description: 'Echoes the device it was given.',
    inputShape: { device: z.string() },
    run,
  });
}

afterEach(async () => {
  await client?.close();
  client = undefined;
});

describe('createServer', () => {
  it('lists the definitions it was given, in order, with their descriptions and input shapes', async () => {
    const connected = await connect(
      defineTool({ name: 'first_tool', description: 'The first.', inputShape: {}, run: () => Promise.resolve({}) }),
      echo(() => Promise.resolve({})),
    );
    const { tools } = await connected.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(['first_tool', 'echo_tool']);
    expect(tools[0]?.description).toBe('The first.');
    expect(tools[0]?.inputSchema.properties ?? {}).toEqual({});
    expect(tools[1]?.inputSchema).toMatchObject({
      type: 'object',
      properties: { device: { type: 'string' } },
      required: ['device'],
    });
  });

  it('returns the data a definition produced as a JSON Tool Result', async () => {
    const run = vi.fn<(input: { device: string }) => Promise<object>>(() => Promise.resolve({ device: 'Pixel_9' }));
    const connected = await connect(echo(run));
    const result = await connected.callTool({ name: 'echo_tool', arguments: { device: 'Pixel_9' } });
    expect(result.isError).toBeFalsy();
    expect(run.mock.calls[0]?.[0]).toEqual({ device: 'Pixel_9' });
    expect(JSON.parse(textOf(result))).toEqual({ ok: true, device: 'Pixel_9' });
  });

  it('returns a raised DomainError as an error Tool Result with its code and hint', async () => {
    const connected = await connect(
      echo(() => Promise.reject(new DomainError('DEVICE_NOT_FOUND', 'no such device', 'run device_list'))),
    );
    const result = await connected.callTool({ name: 'echo_tool', arguments: { device: 'Nope' } });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({
      ok: false,
      error: { code: 'DEVICE_NOT_FOUND', message: 'no such device', hint: 'run device_list' },
    });
  });

  it('returns an unexpected throwable as COMMAND_FAILED without a stack trace', async () => {
    const connected = await connect(echo(() => Promise.reject(new Error('boom'))));
    const result = await connected.callTool({ name: 'echo_tool', arguments: { device: 'Pixel_9' } });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({ ok: false, error: { code: 'COMMAND_FAILED', message: 'boom' } });
    expect(textOf(result)).not.toMatch(/\bat .+:\d+:\d+/);
  });

  it.each([{}, { device: 5 }])('rejects arguments %j with the SDK plain-text validation error', async (args) => {
    const run = vi.fn<(input: { device: string }) => Promise<object>>(() => Promise.resolve({}));
    const connected = await connect(echo(run));
    const result = await connected.callTool({ name: 'echo_tool', arguments: args });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('Input validation error');
    expect(run).not.toHaveBeenCalled();
  });

  it('passes the request cancellation signal to the definition', async () => {
    let seen: AbortSignal | undefined;
    let started!: () => void;
    const hasStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const connected = await connect(
      echo((_input, { signal }) => {
        seen = signal;
        started();
        return new Promise((resolve) => {
          signal?.addEventListener('abort', () => resolve({ device: 'Pixel_9' }));
        });
      }),
    );
    const controller = new AbortController();
    const pending = connected.callTool({ name: 'echo_tool', arguments: { device: 'Pixel_9' } }, undefined, {
      signal: controller.signal,
    });
    pending.catch(() => undefined);
    await hasStarted;
    controller.abort();
    await expect(pending).rejects.toBeDefined();
    await vi.waitFor(() => expect(seen?.aborted).toBe(true));
  });
});
