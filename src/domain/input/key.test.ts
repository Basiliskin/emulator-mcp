import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { KEY_NAMES, Key, PHYSICAL_DEVICE_KEY_NAMES, isOnPhysicalDevice } from './key.js';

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

  it('records the iPhone Keys as a subset of KEY_NAMES that excludes back and power', () => {
    expect(PHYSICAL_DEVICE_KEY_NAMES.every((name) => KEY_NAMES.some((known) => known === name))).toBe(true);
    expect(PHYSICAL_DEVICE_KEY_NAMES).not.toContain('back');
    expect(PHYSICAL_DEVICE_KEY_NAMES).not.toContain('power');
  });

  it.each(KEY_NAMES)('tells whether %s is on an iPhone', (key) => {
    expect(isOnPhysicalDevice(key)).toBe(['home', 'volume_up', 'volume_down'].includes(key));
  });
});
