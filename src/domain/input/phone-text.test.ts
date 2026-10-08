import { describe, expect, it } from 'vitest';
import { PhoneText } from './phone-text.js';

describe('PhoneText', () => {
  it.each(['hello', 'café', '日本語', '😀', "it's", 'a"b', 'line\nbreak', 'a'.repeat(40)])('accepts %j', (raw) => {
    expect(PhoneText.parse(raw)).toBe(raw);
  });

  it('counts characters, not UTF-16 units', () => {
    expect(PhoneText.parse('😀'.repeat(40))).toBe('😀'.repeat(40));
  });

  it.each(['', 'a'.repeat(41), '😀'.repeat(41)])('rejects %j with INVALID_ARGUMENT and a hint', (raw) => {
    expect(() => PhoneText.parse(raw)).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT', hint: expect.stringContaining('1 to 40 characters') as unknown }) as Error);
  });
});
