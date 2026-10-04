import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { DomainError } from '../../domain/shared/errors.js';
import { screenTools } from './screen-tools.js';
import { SERVER_INSTRUCTIONS } from './server-instructions.js';
import { createServer } from './server.js';
import { defineTool, ToolOutputWithPng, type ToolDefinition, type ToolRunContext } from './tool-definition.js';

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

type Block = { type: string; text?: string; data?: string; mimeType?: string };

function blocksOf(result: Awaited<ReturnType<Client['callTool']>>): Block[] {
  return result.content as Block[];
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
  it('returns the server instructions on initialize', async () => {
    const connected = await connect();
    expect(connected.getInstructions()).toBe(SERVER_INSTRUCTIONS);
  });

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

  describe('a Tool returning a ToolOutputWithPng', () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2, 3]);

    async function call(png: Uint8Array) {
      const connected = await connect(echo(() => Promise.resolve(new ToolOutputWithPng({ value: 1 }, png))));
      return connected.callTool({ name: 'echo_tool', arguments: { device: 'Pixel_9' } });
    }

    it('returns the JSON text block first and an image/png block second', async () => {
      const result = await call(bytes);
      expect(result.isError).toBeFalsy();
      expect(blocksOf(result).map((block) => block.type)).toEqual(['text', 'image']);
      expect(blocksOf(result)[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    });

    it('encodes the image data as base64 that decodes to the original bytes', async () => {
      const result = await call(bytes);
      expect(new Uint8Array(Buffer.from(blocksOf(result)[1]?.data ?? '', 'base64'))).toEqual(bytes);
    });

    it('encodes only the viewed bytes when the PNG is a sub-array of a larger buffer', async () => {
      const result = await call(new Uint8Array([9, 9, ...bytes, 9]).subarray(2, 2 + bytes.length));
      expect(new Uint8Array(Buffer.from(blocksOf(result)[1]?.data ?? '', 'base64'))).toEqual(bytes);
    });

    it('keeps the image out of the JSON Tool Result', async () => {
      const result = await call(bytes);
      expect(JSON.parse(textOf(result))).toEqual({ ok: true, value: 1 });
      expect(textOf(result)).not.toContain('png');
      expect(textOf(result)).not.toContain(blocksOf(result)[1]?.data ?? '');
    });
  });

  it('returns a single error block and no image when a Tool throws', async () => {
    const connected = await connect(echo(() => Promise.reject(new Error('boom'))));
    const result = await connected.callTool({ name: 'echo_tool', arguments: { device: 'Pixel_9' } });
    expect(result.isError).toBe(true);
    expect(blocksOf(result)).toHaveLength(1);
  });

  it('returns a single text block for a Tool that returns a plain object', async () => {
    const connected = await connect(echo(() => Promise.resolve({ device: 'Pixel_9' })));
    const result = await connected.callTool({ name: 'echo_tool', arguments: { device: 'Pixel_9' } });
    expect(result.isError).toBeFalsy();
    expect(blocksOf(result)).toHaveLength(1);
    expect(blocksOf(result)[0]).toMatchObject({ type: 'text' });
  });

  describe('the screen_screenshot Tool', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 7]);
    const saved = {
      path: '/artifacts/shot.png',
      sizeBytes: png.byteLength,
      shownSize: { width: 540, height: 1200 },
      screenSize: { width: 1080, height: 2400 },
    };

    async function callScreenshot(execute: () => Promise<{ screenshot: typeof saved; png: Uint8Array }>, args: Record<string, unknown> = { device: 'Pixel_9' }) {
      const connected = await connect(...screenTools({ takeScreenshot: { execute } }));
      return connected.callTool({ name: 'screen_screenshot', arguments: args });
    }

    it('returns the unchanged JSON text block and then the Screenshot as an image/png block', async () => {
      const result = await callScreenshot(() => Promise.resolve({ screenshot: saved, png }));
      expect(result.isError).toBeFalsy();
      expect(blocksOf(result).map((block) => block.type)).toEqual(['text', 'image']);
      expect(JSON.parse(textOf(result))).toEqual({ ok: true, screenshot: saved });
      expect(blocksOf(result)[1]?.mimeType).toBe('image/png');
      expect(new Uint8Array(Buffer.from(blocksOf(result)[1]?.data ?? '', 'base64'))).toEqual(png);
    });

    it('refuses a non-number max_width with the SDK plain-text error, not a Tool Result', async () => {
      const execute = vi.fn(() => Promise.resolve({ screenshot: saved, png }));
      const result = await callScreenshot(execute, { device: 'Pixel_9', max_width: '400' });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('Input validation error');
      expect(execute).not.toHaveBeenCalled();
    });

    it('returns one error block and no image when the device is not booted', async () => {
      const result = await callScreenshot(() =>
        Promise.reject(new DomainError('DEVICE_NOT_BOOTED', 'Device Pixel_9 is not booted.', 'Call device_boot first.')),
      );
      expect(result.isError).toBe(true);
      expect(blocksOf(result)).toHaveLength(1);
      expect(JSON.parse(textOf(result))).toMatchObject({ ok: false, error: { code: 'DEVICE_NOT_BOOTED' } });
    });
  });
});
