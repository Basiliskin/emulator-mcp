import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAmStartView, type AmStartViewResult } from './am-start-view-parser.js';

const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8');

const amStartView = (kase: string) => ({
  exitCode: Number(fixture(`am-start-view.${kase}.exitcode.txt`).trim()),
  stdout: fixture(`am-start-view.${kase}.stdout.txt`),
  stderr: fixture(`am-start-view.${kase}.stderr.txt`),
});

const expected: Record<string, AmStartViewResult> = {
  success: 'opened',
  'no-handler': 'no-handler',
  'mid-boot': 'error',
  'device-not-running': 'error',
};

const capturedCases = readdirSync(new URL('./__fixtures__/', import.meta.url))
  .map((file) => /^am-start-view\.(.+)\.exitcode\.txt$/.exec(file)?.[1])
  .filter((kase): kase is string => kase !== undefined);

describe('parseAmStartView', () => {
  it('has an expectation for every captured am-start-view case', () => {
    expect(capturedCases.sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('reads the %s capture as %s', (kase, result) => {
    expect(parseAmStartView(amStartView(kase))).toBe(result);
  });

  it('reads a success with a Warning line as opened', () => {
    const output = {
      exitCode: 0,
      stdout: 'Starting: Intent { act=android.intent.action.VIEW dat=https://example.com/... }\nWarning: Activity not started, its current task has been brought to the front\n',
      stderr: '',
    };
    expect(parseAmStartView(output)).toBe('opened');
  });

  it.each([
    ['exit 0 without the Starting line', { exitCode: 0, stdout: '', stderr: '' }],
    ['exit 1 without the resolve message', { exitCode: 1, stdout: 'Starting: Intent { }\n', stderr: 'Error: something odd\n' }],
    ['exit 255 with the resolve message', { exitCode: 255, stdout: '', stderr: 'unable to resolve Intent\n' }],
    ['exit 0 with the resolve message only', { exitCode: 0, stdout: '', stderr: 'unable to resolve Intent\n' }],
  ])('reads %s as error', (_, output) => {
    expect(parseAmStartView(output)).toBe('error');
  });
});
