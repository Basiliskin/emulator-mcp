#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListDevices } from '../application/list-devices.js';
import { AndroidDeviceCatalog } from '../infrastructure/android/android-device-catalog.js';
import { NodeCommandRunner } from '../infrastructure/command/node-command-runner.js';
import { createServer } from './mcp/server.js';

async function main(): Promise<void> {
  const catalog = new AndroidDeviceCatalog(new NodeCommandRunner(), {
    adbPath: 'adb',
    emulatorPath: 'emulator',
    commandTimeoutMs: 30_000,
  });
  const server = createServer({ listDevices: new ListDevices([catalog]) });
  await server.connect(new StdioServerTransport());
  console.error('emulator-mcp: listening on stdio');
}

main().catch((error: unknown) => {
  console.error('emulator-mcp: fatal error', error);
  process.exit(1);
});
