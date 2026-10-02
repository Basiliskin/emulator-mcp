#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { BootDevice } from '../application/boot-device.js';
import { GetAppInfo } from '../application/get-app-info.js';
import { GetDeviceStatus } from '../application/get-device-status.js';
import { ListDevices } from '../application/list-devices.js';
import { ShutdownDevice } from '../application/shutdown-device.js';
import { AndroidAppInspector } from '../infrastructure/android/android-app-inspector.js';
import { AndroidDeviceCatalog } from '../infrastructure/android/android-device-catalog.js';
import { AndroidEmulatorBooter } from '../infrastructure/android/android-emulator-booter.js';
import { AndroidEmulatorStopper } from '../infrastructure/android/android-emulator-stopper.js';
import { NodeCommandRunner } from '../infrastructure/command/node-command-runner.js';
import { EmulatorProcessRegistry } from '../infrastructure/process/emulator-process-registry.js';
import { installExitCleanup } from './exit-cleanup.js';
import { createServer } from './mcp/server.js';

async function main(): Promise<void> {
  const registry = new EmulatorProcessRegistry();
  installExitCleanup({ registry, signals: process, stdin: process.stdin, exit: (code) => process.exit(code) });
  const runner = new NodeCommandRunner();
  const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
  const now = (): number => Date.now();
  const catalog = new AndroidDeviceCatalog(runner, {
    adbPath: 'adb',
    emulatorPath: 'emulator',
    commandTimeoutMs: 30_000,
  });
  const booter = new AndroidEmulatorBooter({
    runner,
    registry,
    adbPath: 'adb',
    emulatorPath: 'emulator',
    commandTimeoutMs: 30_000,
    bootTimeoutMs: 120_000,
    pollIntervalMs: 1_000,
    sleep,
    now,
  });
  const stopper = new AndroidEmulatorStopper({
    runner,
    registry,
    adbPath: 'adb',
    commandTimeoutMs: 30_000,
    shutdownTimeoutMs: 15_000,
    pollIntervalMs: 1_000,
    sleep,
    now,
  });
  const inspector = new AndroidAppInspector({ runner, adbPath: 'adb', commandTimeoutMs: 30_000 });
  const server = createServer({
    listDevices: new ListDevices([catalog]),
    bootDevice: new BootDevice([catalog], booter),
    getDeviceStatus: new GetDeviceStatus([catalog]),
    shutdownDevice: new ShutdownDevice([catalog], stopper),
    getAppInfo: new GetAppInfo([catalog], inspector),
  });
  await server.connect(new StdioServerTransport());
  console.error('emulator-mcp: listening on stdio');
}

main().catch((error: unknown) => {
  console.error('emulator-mcp: fatal error', error);
  process.exit(1);
});
