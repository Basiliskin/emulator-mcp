import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBootCompleted } from './boot-completed-parser.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');

const getprop = (state: 'offline' | 'booting' | 'booted') => ({
  exitCode: state === 'offline' ? Number(fixture('getprop-boot-completed.offline.exitcode.txt').trim()) : 0,
  stdout: fixture(`getprop-boot-completed.${state}.stdout.txt`),
  stderr: state === 'offline' ? fixture('getprop-boot-completed.offline.stderr.txt') : '',
});

describe('parseBootCompleted', () => {
  it('is false while the device is offline, false before the property is set, true once booted', () => {
    expect([getprop('offline'), getprop('booting'), getprop('booted')].map(parseBootCompleted)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('is false for a failed adb call even when stdout is 1', () => {
    expect(parseBootCompleted({ exitCode: 1, stdout: '1\n', stderr: '' })).toBe(false);
  });

  it('tolerates CRLF line endings', () => {
    expect(parseBootCompleted({ exitCode: 0, stdout: '1\r\n', stderr: '' })).toBe(true);
  });

  it.each(['0\n', '10\n', ''])('is false for stdout %j', (stdout) => {
    expect(parseBootCompleted({ exitCode: 0, stdout, stderr: '' })).toBe(false);
  });

  it('ignores a 1 that appears only in stderr', () => {
    expect(parseBootCompleted({ exitCode: 0, stdout: '', stderr: '1\n' })).toBe(false);
  });
});
