import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResult } from '../../application/tool-result.js';

export function toMcpContent(result: ToolResult<object>, png?: Uint8Array): CallToolResult {
  const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify(result) }];
  if (!result.ok) return { content, isError: true };
  if (png !== undefined) {
    const data = Buffer.from(png.buffer, png.byteOffset, png.byteLength).toString('base64');
    content.push({ type: 'image', mimeType: 'image/png', data });
  }
  return { content };
}
