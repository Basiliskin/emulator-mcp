import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { KEY_NAMES, Key } from './key.js';

const HINT = 'Use one of: back, home, enter, delete, app_switch, power, volume_up, volume_down.';

describe('Key', () => {
  it('lists exactly the eight key names in the agreed order', () => {
    expect(KEY_NAMES).toEqual(['back', 'home', 'enter', 'delete', 'app_switch', 'power', 'volume_up', 'volume_down']);
  });

  it.each(KEY_NAMES)('accepts %s', (name) => {
    expect(Key.parse(name)).toBe(name);
  });

  it.each(['', 'HOME', ' home', 'home ', '3', 'KEYCODE_HOME', 'menu', 'home;reboot'])('rejects %j', (raw) => {
    expect(() => Key.parse(raw)).toThrow(DomainError);
    expect(() => Key.parse(raw)).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT', hint: HINT }));
  });

  it('echoes only the first 80 characters of a rejected key, JSON-quoted', () => {
    expect(() => Key.parse('x'.repeat(200))).toThrow(expect.objectContaining({ message: `Invalid key: ${JSON.stringify('x'.repeat(80))}` }));
  });
});
