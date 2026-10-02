import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { BootDevice } from '../../application/boot-device.js';
import type { GetAppInfo } from '../../application/get-app-info.js';
import type { GetDeviceStatus } from '../../application/get-device-status.js';
import type { LaunchApp } from '../../application/launch-app.js';
import type { TerminateApp } from '../../application/terminate-app.js';
import type { ListDevices } from '../../application/list-devices.js';
import type { ShutdownDevice } from '../../application/shutdown-device.js';
import { toMcpContent } from './tool-result-mapper.js';

const DEVICE_LIST_DESCRIPTION =
  'Lists Android emulators (iOS simulators to follow). A running emulator\'s `id` is its adb serial ' +
  "(e.g. emulator-5554); a shut-down emulator's `id` is its AVD name. `name` is the AVD name in both " +
  'cases and stays the same across boot, so use `name` to match an entry before and after boot.';

const DEVICE_BOOT_DESCRIPTION =
  'Boots an Android emulator and waits until it has finished booting. `device` is the AVD name or adb serial. ' +
  'May take up to 120 s; if your client times out, call device_boot again or device_status — a second emulator ' +
  'is never started. Returns the booted device.';

const DEVICE_STATUS_DESCRIPTION =
  'Reports the current state of one device by AVD name or adb serial. `booted` means adb reports the device ' +
  'online; only device_boot waits for boot completion.';

const DEVICE_SHUTDOWN_DESCRIPTION =
  'Stops a running Android emulator and waits until it is gone. `device` is the AVD name or adb serial. ' +
  'Succeeds without doing anything if the device is already shut down. Returns the device in state `shutdown`.';

const APP_INFO_DESCRIPTION =
  'Reports whether an app is installed on a running Android device. `device` is the AVD name or adb serial; ' +
  '`appId` is the Android package name (e.g. com.example.app). Returns `{ app: { id, installed } }`; an app ' +
  'that is not installed is a normal answer with `installed: false`, not an error. The device must be booted ' +
  'first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.';

const APP_LAUNCH_DESCRIPTION =
  "Opens an app's launcher activity on a running Android device. `device` is the AVD name or adb serial; " +
  '`appId` is the Android package name (e.g. com.example.app). Returns `{ app: { id } }`. An app that is not ' +
  'installed or has no launcher activity is the error APP_NOT_INSTALLED — check with app_info. The device must ' +
  'be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, ' +
  'then retry.';

const APP_TERMINATE_DESCRIPTION =
  'Force-stops an app on a booted Android device. `device` is the AVD name or adb serial; `appId` is the ' +
  'Android package name (e.g. com.example.app). Returns `{ app: { id } }`. Succeeds without doing anything if ' +
  'the app is not running or not installed. The device must be booted first: on a shut-down or still-booting ' +
  'device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.';

export interface ServerDeps {
  readonly listDevices: ListDevices;
  readonly bootDevice: BootDevice;
  readonly getDeviceStatus: GetDeviceStatus;
  readonly shutdownDevice: ShutdownDevice;
  readonly getAppInfo: GetAppInfo;
  readonly launchApp: LaunchApp;
  readonly terminateApp: TerminateApp;
}

export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer({ name: 'emulator-mcp', version: readPackageVersion() });
  server.registerTool(
    'device_list',
    { description: DEVICE_LIST_DESCRIPTION, inputSchema: {} },
    async () => toMcpContent(await deps.listDevices.execute()),
  );
  server.registerTool(
    'device_boot',
    { description: DEVICE_BOOT_DESCRIPTION, inputSchema: { device: z.string() } },
    async (args, extra) =>
      toMcpContent(await deps.bootDevice.execute({ device: args.device }, { signal: extra.signal })),
  );
  server.registerTool(
    'device_status',
    { description: DEVICE_STATUS_DESCRIPTION, inputSchema: { device: z.string() } },
    async (args) => toMcpContent(await deps.getDeviceStatus.execute({ device: args.device })),
  );
  server.registerTool(
    'device_shutdown',
    { description: DEVICE_SHUTDOWN_DESCRIPTION, inputSchema: { device: z.string() } },
    async (args) => toMcpContent(await deps.shutdownDevice.execute({ device: args.device })),
  );
  server.registerTool(
    'app_info',
    { description: APP_INFO_DESCRIPTION, inputSchema: { device: z.string(), appId: z.string() } },
    async (args) => toMcpContent(await deps.getAppInfo.execute(args)),
  );
  server.registerTool(
    'app_launch',
    { description: APP_LAUNCH_DESCRIPTION, inputSchema: { device: z.string(), appId: z.string() } },
    async (args) => toMcpContent(await deps.launchApp.execute(args)),
  );
  server.registerTool(
    'app_terminate',
    { description: APP_TERMINATE_DESCRIPTION, inputSchema: { device: z.string(), appId: z.string() } },
    async (args) => toMcpContent(await deps.terminateApp.execute(args)),
  );
  return server;
}

function readPackageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return manifest.version;
}
