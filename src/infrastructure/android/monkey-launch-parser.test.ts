import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMonkeyLaunch, type MonkeyLaunchResult } from './monkey-launch-parser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const monkeyLaunch = (kase: string) => ({
  exitCode: Number(fixture(`monkey-launch.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`monkey-launch.${kase}.stdout.txt`),
  stderr: fixture(`monkey-launch.${kase}.stderr.txt`),
});

const expected: Record<string, MonkeyLaunchResult> = {
  success: 'launched',
  'not-installed': 'not-installed',
  'no-launcher': 'not-installed',
  'mid-boot': 'not-booted',
  'device-not-running': 'error',
};

const capturedCases = readdirSync(new URL('./__fixtures__/', import.meta.url))
  .map((file) => /^monkey-launch\.(.+)\.exitcode\.txt$/.exec(file)?.[1])
  .filter((kase): kase is string => kase !== undefined);

describe('parseMonkeyLaunch', () => {
  it('has an expectation for every captured monkey-launch case', () => {
    expect(capturedCases.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('reads the %s capture as %s', (kase, result) => {
    expect(parseMonkeyLaunch(monkeyLaunch(kase))).toBe(result);
  });

  it.each([
    ['exit 0 without the Events injected line', { exitCode: 0, stdout: '  bash arg: 1\n', stderr: '' }],
    ['exit 252 without the abort line', { exitCode: 252, stdout: '  bash arg: 1\n', stderr: '' }],
    ['exit 137 with an Events injected line', { exitCode: 137, stdout: 'Events injected: 1\n', stderr: '' }],
    ['exit 1 with other stderr', { exitCode: 1, stdout: '', stderr: 'something odd\n' }],
  ])('reads %s as error', (_, output) => {
    expect(parseMonkeyLaunch(output)).toBe('error');
  });
});
