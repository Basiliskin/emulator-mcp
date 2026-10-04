import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { parseAppDetails } from './app-details-parser.js';

const capture = (kase: string): string =>
  readFileSync(new URL(`./__fixtures__/dumpsys-package.${kase}.stdout.txt`, import.meta.url), 'utf8');

const TESTAPP = AppId.parse('com.example.testapp');
const SETTINGS = AppId.parse('com.android.settings');

describe('parseAppDetails', () => {
  it('omits versionName when the app declares none and reports its versionCode', () => {
    const details = parseAppDetails(capture('testapp'), TESTAPP);
    expect(details).toStrictEqual({ versionCode: 0 });
    expect(typeof details.versionCode).toBe('number');
  });

  it('reads versionName and a numeric versionCode of a system app from its own Package block', () => {
    expect(parseAppDetails(capture('settings'), SETTINGS)).toStrictEqual({ versionCode: 36, versionName: '16' });
  });

  it('parses a dump cut short after the Package block began', () => {
    expect(parseAppDetails(capture('mid-boot-partial'), TESTAPP)).toStrictEqual({ versionCode: 0 });
  });

  it.each([
    ['empty output', ''],
    ['a garbled string', 'garbage\nPackages:\n  not a package\n'],
    ['the absent-app capture', capture('absent')],
    ['another package asked for', capture('testapp')],
  ])('throws COMMAND_FAILED for %s', (_name, stdout) => {
    expect(() => parseAppDetails(stdout, SETTINGS)).toThrowError(expect.objectContaining({ code: 'COMMAND_FAILED' }));
  });

  it('throws COMMAND_FAILED when the Package block has no versionCode line', () => {
    const stdout = 'Packages:\n  Package [com.example.testapp] (abc):\n    versionName=1.0\n';
    expect(() => parseAppDetails(stdout, TESTAPP)).toThrowError(expect.objectContaining({ code: 'COMMAND_FAILED' }));
  });
});
