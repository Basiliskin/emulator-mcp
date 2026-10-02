import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { AppPackageFile } from './app-package-file.js';

function rejection(raw: string): DomainError {
  try {
    AppPackageFile.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to be rejected`);
}

function pathOfLength(length: number): string {
  return `/${'a'.repeat(length - 5)}.apk`;
}

describe('AppPackageFile.parse', () => {
  it.each([
    ['plain', '/tmp/app.apk'],
    ['with spaces', '/Users/me/My Apps/app debug.apk'],
    ['nested directories', '/Users/me/app/build/outputs/apk/debug/app-debug.apk'],
  ])('accepts a %s path', (_name, raw) => {
    expect(AppPackageFile.parse(raw)).toBe(raw);
  });

  it.each([
    ['relative', 'app.apk'],
    ['dot-relative', './app.apk'],
    ['option-looking', '-r'],
    ['empty string', ''],
    ['wrong suffix', '/tmp/app.zip'],
    ['upper-case suffix', '/tmp/app.APK'],
    ['trailing space', '/tmp/app.apk '],
    ['newline', '/tmp/a\npp.apk'],
    ['NUL', '/tmp/a\u0000pp.apk'],
    ['DEL', '/tmp/a\u007Fpp.apk'],
  ])('rejects a %s path', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('accepts a path of exactly 1024 characters', () => {
    const raw = pathOfLength(1024);
    expect(raw).toHaveLength(1024);
    expect(AppPackageFile.parse(raw)).toBe(raw);
  });

  it('rejects a path of 1025 characters', () => {
    const raw = pathOfLength(1025);
    expect(raw).toHaveLength(1025);
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('explains the rule and gives a valid example in the hint', () => {
    const error = rejection('app.apk');
    expect(error.message).toBe('Invalid app package file: "app.apk"');
    expect(error.hint).toContain('absolute path');
    expect(error.hint).toContain('.apk');
    const example = '/Users/me/app/build/app-debug.apk';
    expect(error.hint).toContain(example);
    expect(AppPackageFile.parse(example)).toBe(example);
  });

  it('does not echo an oversized input back in full', () => {
    const raw = `/${'a'.repeat(5000)}.zip`;
    const error = rejection(raw);
    expect(error.message).toBe(`Invalid app package file: ${JSON.stringify(raw.slice(0, 80))}`);
    expect(error.message).toContain('/aaaa');
    expect(error.message).not.toContain(raw);
  });

  it('shows a newline in the input escaped, not as a real line break', () => {
    const error = rejection('/tmp/a\npp.apk');
    expect(error.message).toContain('\\n');
    expect(error.message).not.toContain('\n');
  });
});
