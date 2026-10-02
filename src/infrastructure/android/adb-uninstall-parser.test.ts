import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAdbUninstall, type AdbUninstallOutcome } from './adb-uninstall-parser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const adbUninstall = (kase: string) => ({
  exitCode: Number(fixture(`adb-uninstall.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`adb-uninstall.${kase}.stdout.txt`),
  stderr: fixture(`adb-uninstall.${kase}.stderr.txt`),
});

const expected: Record<string, AdbUninstallOutcome> = {
  success: 'uninstalled',
  'not-installed': 'not-installed',
  'mid-boot': 'error',
  'device-not-running': 'error',
};

const capturedCases = readdirSync(new URL('./__fixtures__/', import.meta.url))
  .map((file) => /^adb-uninstall\.(.+)\.exitcode\.txt$/.exec(file)?.[1])
  .filter((kase): kase is string => kase !== undefined);

describe('parseAdbUninstall', () => {
  it('has an expectation for every captured adb-uninstall case', () => {
    expect(capturedCases).toHaveLength(4);
    expect(capturedCases.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('reads the %s capture as %s', (kase, outcome) => {
    expect(parseAdbUninstall(adbUninstall(kase))).toBe(outcome);
  });

  it.each([
    ['the success text with exit 1', { exitCode: 1, stdout: 'Success\n', stderr: '' }],
    ['success with an extra stdout line', { exitCode: 0, stdout: 'Success\nextra\n', stderr: '' }],
    ['the success text on stderr', { exitCode: 0, stdout: '', stderr: 'Success\n' }],
    ['success with a warning on stderr', { exitCode: 0, stdout: 'Success\n', stderr: 'warning\n' }],
    ['the failure line with exit 0', { exitCode: 0, stdout: 'Failure [DELETE_FAILED_INTERNAL_ERROR]\n', stderr: '' }],
    ['the failure line on stderr', { exitCode: 1, stdout: '', stderr: 'Failure [DELETE_FAILED_INTERNAL_ERROR]\n' }],
    [
      'a different failure code',
      { exitCode: 1, stdout: 'Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]\n', stderr: '' },
    ],
    ['empty output with exit 0', { exitCode: 0, stdout: '', stderr: '' }],
  ])('reads %s as error', (_, output) => {
    expect(parseAdbUninstall(output)).toBe('error');
  });
});
