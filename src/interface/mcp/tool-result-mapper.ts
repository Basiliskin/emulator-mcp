import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ToolResult } from '../../application/tool-result.js';

export function toMcpContent(result: ToolResult<object>): CallToolResult {
  const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify(result) }];
  return result.ok ? { content } : { content, isError: true };
}
