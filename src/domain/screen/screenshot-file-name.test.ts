import { describe, expect, it } from 'vitest';
import { DeviceId } from '../device/device-id.js';
import { screenshotFileName } from './screenshot-file-name.js';

const NOON = Date.UTC(2026, 0, 1, 12, 0, 0);

describe('screenshotFileName', () => {
  it('produces the spec example name', () => {
    expect(screenshotFileName(DeviceId.parse('emulator-5554'), NOON)).toBe(
      'emulator-5554-20260101-120000.png',
    );
  });

  it.each([
    ['emulator-5554', 'emulator-5554-20260101-120000.png'],
    ['.', '_-20260101-120000.png'],
    ['..', '__-20260101-120000.png'],
    ['.hidden', '_hidden-20260101-120000.png'],
    ['a:b', 'a_b-20260101-120000.png'],
    ['a.b', 'a_b-20260101-120000.png'],
    ['Medium_Phone_API_36.1', 'Medium_Phone_API_36_1-20260101-120000.png'],
  ])('turns %s into a single safe path segment', (raw, expected) => {
    const name = screenshotFileName(DeviceId.parse(raw), NOON);

    expect(name).toBe(expected);
    expect(name).not.toMatch(/[/\\]/);
    expect(name.startsWith('.')).toBe(false);
    expect(name.endsWith('.png')).toBe(true);
    expect(name).not.toBe('.');
    expect(name).not.toBe('..');
  });

  it('keeps every character DeviceId allows inside the safe set', () => {
    const allowed = 'ABCxyz019._:-';
    for (const first of allowed.replace('-', '')) {
      for (const rest of allowed) {
        const name = screenshotFileName(DeviceId.parse(`${first}${rest}`), NOON);
        expect(name).toMatch(/^[A-Za-z0-9_-]+-\d{8}-\d{6}(-\d+)?\.png$/);
      }
    }
  });

  it('formats the time in UTC just before midnight', () => {
    const name = screenshotFileName(DeviceId.parse('emulator-5554'), Date.UTC(2026, 0, 1, 23, 59, 59));

    expect(name).toBe('emulator-5554-20260101-235959.png');
  });

  it('truncates milliseconds instead of rounding', () => {
    const name = screenshotFileName(DeviceId.parse('emulator-5554'), NOON + 999);

    expect(name).toBe('emulator-5554-20260101-120000.png');
  });

  it('adds the attempt suffix only from attempt 2', () => {
    const address = DeviceId.parse('emulator-5554');

    expect(screenshotFileName(address, NOON, 1)).toBe('emulator-5554-20260101-120000.png');
    expect(screenshotFileName(address, NOON, 2)).toBe('emulator-5554-20260101-120000-2.png');
    expect(screenshotFileName(address, NOON, 5)).toBe('emulator-5554-20260101-120000-5.png');
  });
});
