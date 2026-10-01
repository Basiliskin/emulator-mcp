import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { DeviceId } from './device-id.js';

describe('DeviceId.parse', () => {
  it.each(['emulator-5554', '3F2A9C1E-5B7D-4E8A-9C3D-1A2B3C4D5E6F', 'Medium_Phone_API_36.1', 'host:5555'])(
    'accepts %s',
    (raw) => {
      expect(DeviceId.parse(raw)).toBe(raw);
    },
  );

  it.each([
    ['empty', ''],
    ['leading dash', '-s'],
    ['space', 'emulator 5554'],
    ['semicolon', 'a;b'],
    ['dollar', '$(whoami)'],
    ['trailing newline', 'emulator-5554\n'],
    ['embedded newline', 'abc\nrm'],
    ['non-ASCII letter', 'emulätor'],
  ])('rejects %s with INVALID_ARGUMENT', (_label, raw) => {
    expect(() => DeviceId.parse(raw)).toThrow(DomainError);
    try {
      DeviceId.parse(raw);
    } catch (error) {
      expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
    }
  });
});
