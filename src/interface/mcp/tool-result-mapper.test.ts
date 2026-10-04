import { describe, expect, it } from 'vitest';
import { fail, ok } from '../../application/tool-result.js';
import { toMcpContent } from './tool-result-mapper.js';

describe('toMcpContent', () => {
  it('adds no image block for a failure result even when bytes are given', () => {
    const result = toMcpContent(fail('SCREENSHOT_FAILED', 'no frame'), new Uint8Array([1, 2, 3]));
    expect(result.isError).toBe(true);
    expect(result.content).toHaveLength(1);
    expect(result.content[0]).toMatchObject({ type: 'text' });
  });

  it('adds no image block for a success result without bytes', () => {
    const result = toMcpContent(ok({ value: 1 }));
    expect(result.isError).toBeUndefined();
    expect(result.content).toHaveLength(1);
  });
});
