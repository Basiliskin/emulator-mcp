import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from '../../application/tool-result.js';
import { SERVER_INSTRUCTIONS } from './server-instructions.js';
import { ToolOutputWithPng, type ToolDefinition } from './tool-definition.js';
import { toMcpContent } from './tool-result-mapper.js';

export function createServer(definitions: readonly ToolDefinition[]): McpServer {
  const server = new McpServer(
    { name: 'emulator-mcp', version: readPackageVersion() },
    { instructions: SERVER_INSTRUCTIONS },
  );
  for (const definition of definitions) {
    server.registerTool(
      definition.name,
      { description: definition.description, inputSchema: definition.inputShape },
      async (args, extra) => {
        let png: Uint8Array | undefined;
        const result = await runTool(async () => {
          const output = await definition.run(args, { signal: extra.signal });
          if (!(output instanceof ToolOutputWithPng)) return output;
          png = output.png;
          return output.data;
        });
        return toMcpContent(result, png);
      },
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
