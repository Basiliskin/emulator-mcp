import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ListDevices } from '../../application/list-devices.js';
import { toMcpContent } from './tool-result-mapper.js';

const DEVICE_LIST_DESCRIPTION =
  'Lists Android emulators (iOS simulators to follow). A running emulator\'s `id` is its adb serial ' +
  "(e.g. emulator-5554); a shut-down emulator's `id` is its AVD name. `name` is the AVD name in both " +
  'cases and stays the same across boot, so use `name` to match an entry before and after boot.';

export interface ServerDeps {
  readonly listDevices: ListDevices;
}

export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer({ name: 'emulator-mcp', version: readPackageVersion() });
  server.registerTool(
    'device_list',
    { description: DEVICE_LIST_DESCRIPTION, inputSchema: {} },
    async () => toMcpContent(await deps.listDevices.execute()),
  );
  return server;
}

function readPackageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return manifest.version;
}
