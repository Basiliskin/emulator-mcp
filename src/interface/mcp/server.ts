import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../../application/tool-result.js';
import type { ToolDefinition } from './tool-definition.js';
import { toMcpContent } from './tool-result-mapper.js';

export function createServer(definitions: readonly ToolDefinition[]): McpServer {
  const server = new McpServer({ name: 'emulator-mcp', version: readPackageVersion() });
  for (const definition of definitions) {
    server.registerTool(
      definition.name,
      { description: definition.description, inputSchema: definition.inputShape },
      async (args, extra) => toMcpContent(await runTool(() => definition.run(args, { signal: extra.signal }))),
    );
  }
  return server;
}

function readPackageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return manifest.version;
}
