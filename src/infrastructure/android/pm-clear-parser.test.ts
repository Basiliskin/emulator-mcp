import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePmClear, type PmClearOutcome } from './pm-clear-parser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const pmClear = (kase: string) => ({
  exitCode: Number(fixture(`pm-clear.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`pm-clear.${kase}.stdout.txt`),
  stderr: fixture(`pm-clear.${kase}.stderr.txt`),
});

const expected: Record<string, PmClearOutcome> = {
  success: 'cleared',
  'not-installed': 'not-installed',
  'device-not-running': 'error',
  'mid-boot': 'error',
};

const capturedCases = readdirSync(new URL('./__fixtures__/', import.meta.url))
  .map((file) => /^pm-clear\.(.+)\.exitcode\.txt$/.exec(file)?.[1])
  .filter((kase): kase is string => kase !== undefined);

describe('parsePmClear', () => {
  it('has an expectation for every captured pm-clear case', () => {
    expect(capturedCases.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('reads the %s capture as %s', (kase, outcome) => {
    expect(parsePmClear(pmClear(kase))).toBe(outcome);
  });

  it.each([
    ['empty output with exit 0', { exitCode: 0, stdout: '', stderr: '' }],
    ['the success text with exit 1', { exitCode: 1, stdout: 'Success\n', stderr: '' }],
    ['the success text on stderr', { exitCode: 0, stdout: '', stderr: 'Success\n' }],
    ['success with an extra line', { exitCode: 0, stdout: 'Success\nextra\n', stderr: '' }],
    ['the not-installed text on stdout', { exitCode: 1, stdout: 'Failed\n', stderr: '' }],
    ['the not-installed text with exit 0', { exitCode: 0, stdout: '', stderr: 'Failed\n' }],
    ['the not-installed text with an extra line', { exitCode: 1, stdout: '', stderr: 'Failed\nextra\n' }],
    ['an unseen Java exception', { exitCode: 255, stdout: '', stderr: 'java.lang.SecurityException: Permission Denial\n' }],
  ])('reads %s as error', (_, output) => {
    expect(parsePmClear(output)).toBe('error');
  });
});
