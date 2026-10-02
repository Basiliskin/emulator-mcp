import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePmPath, type PmPathResult } from './pm-path-parser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const pmPath = (kase: string) => ({
  exitCode: Number(fixture(`pm-path.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`pm-path.${kase}.stdout.txt`),
  stderr: fixture(`pm-path.${kase}.stderr.txt`),
});

const expected: Record<string, PmPathResult> = {
  success: 'installed',
  'not-installed': 'not-installed',
  'device-not-running': 'error',
  'mid-boot': 'error',
};

const capturedCases = readdirSync(new URL('./__fixtures__/', import.meta.url))
  .map((file) => /^pm-path\.(.+)\.exitcode\.txt$/.exec(file)?.[1])
  .filter((kase): kase is string => kase !== undefined);

describe('parsePmPath', () => {
  it('has an expectation for every captured pm-path case', () => {
    expect(capturedCases.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('reads the %s capture as %s', (kase, result) => {
    expect(parsePmPath(pmPath(kase))).toBe(result);
  });

  it.each([
    ['CRLF', 'package:/data/app/base.apk\r\n'],
    ['LF', 'package:/data/app/base.apk\n'],
    ['surrounding blank lines', '\r\n\npackage:/data/app/base.apk\n\n'],
    ['no trailing newline', 'package:/data/app/base.apk'],
    ['split apks', 'package:/data/app/base.apk\npackage:/data/app/split_config.en.apk\n'],
  ])('reads a package: line with %s as installed', (_, stdout) => {
    expect(parsePmPath({ exitCode: 0, stdout, stderr: '' })).toBe('installed');
  });

  it.each([
    ['CRLF-only', '\r\n'],
    ['whitespace-only', '  \n'],
  ])('reads exit 1 with %s stdout as not-installed', (_, stdout) => {
    expect(parsePmPath({ exitCode: 1, stdout, stderr: '' })).toBe('not-installed');
  });

  it.each([
    ['empty output with exit 0', { exitCode: 0, stdout: '', stderr: '' }],
    ['exit 1 with unexpected stderr', { exitCode: 1, stdout: '', stderr: 'adb: device offline\n' }],
    ['exit 1 with unexpected stdout', { exitCode: 1, stdout: 'Exception occurred\n', stderr: '' }],
    ['a package: line with a non-zero exit', { exitCode: 1, stdout: 'package:/data/app/base.apk\n', stderr: '' }],
    ['empty output with another exit code', { exitCode: 2, stdout: '', stderr: '' }],
    ['package: only inside a line', { exitCode: 0, stdout: 'Error: no package: found\n', stderr: '' }],
    ['package: only in stderr', { exitCode: 0, stdout: '', stderr: 'package:/data/app/base.apk\n' }],
  ])('reads %s as error', (_, output) => {
    expect(parsePmPath(output)).toBe('error');
  });
});
