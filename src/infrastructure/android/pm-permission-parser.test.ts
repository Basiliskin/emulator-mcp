import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePmPermission, type PmPermissionOutcome } from './pm-permission-parser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const capture = (command: string, kase: string) => ({
  exitCode: Number(fixture(`${command}.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`${command}.${kase}.stdout.txt`),
  stderr: fixture(`${command}.${kase}.stderr.txt`),
});

const common: Record<string, PmPermissionOutcome> = {
  success: 'accepted',
  'variant-success': 'accepted',
  'not-declared': 'accepted',
  'unknown-package': 'not-installed',
  'unknown-permission': 'unknown-permission',
  'not-changeable': 'error',
  'device-not-running': 'error',
  'mid-boot': 'error',
};
const grantOutcomes: Record<string, PmPermissionOutcome> = { ...common, 'already-granted': 'accepted' };
const revokeOutcomes: Record<string, PmPermissionOutcome> = { ...common, 'not-granted': 'accepted' };

const casesOf = (command: string): string[] =>
  readdirSync(new URL('./__fixtures__/', import.meta.url))
    .map((file) => new RegExp(`^${command}\\.(.+)\\.exitcode\\.txt$`).exec(file)?.[1])
    .filter((kase): kase is string => kase !== undefined)
    .sort();

describe.each([
  ['pm-grant', grantOutcomes],
  ['pm-revoke', revokeOutcomes],
] as const)('parsePmPermission on %s captures', (command, outcomes) => {
  it('has an expectation for every captured case', () => {
    expect(casesOf(command)).toEqual(Object.keys(outcomes).sort());
  });

  it.each(Object.entries(outcomes))('reads the %s capture as %s', (kase, outcome) => {
    expect(parsePmPermission(capture(command, kase))).toBe(outcome);
  });
});

describe('parsePmPermission on uncaptured shapes', () => {
  it('reads a zero exit with output as error', () => {
    expect(parsePmPermission({ exitCode: 0, stdout: 'odd\n', stderr: '' })).toBe('error');
  });

  it('does not read a 255 exit without the unknown-permission line as unknown-permission', () => {
    expect(parsePmPermission({ exitCode: 255, stdout: '', stderr: 'java.lang.SecurityException: nope\n' })).toBe('error');
  });
});
