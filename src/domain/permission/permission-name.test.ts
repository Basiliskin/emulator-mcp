import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { PermissionName } from './permission-name.js';

function rejection(raw: string): DomainError {
  try {
    PermissionName.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to be rejected`);
}

function nameOfLength(length: number): string {
  return `a.${'b'.repeat(length - 2)}`;
}

describe('PermissionName.parse', () => {
  it.each(['android.permission.CAMERA', 'android.permission.BLUETOOTH_CONNECT', 'com.example.MY_PERMISSION'])('accepts %s', (raw) => {
    expect(PermissionName.parse(raw)).toBe(raw);
  });

  it.each([
    ['space', 'android.permission.CA MERA'],
    ['single quote', "android.permission.CA'MERA"],
    ['double quote', 'android.permission.CA"MERA'],
    ['backslash', 'android.permission.CA\\MERA'],
    ['dollar', 'android.permission.CA$MERA'],
    ['command substitution', 'android.permission.CA$(id)MERA'],
    ['backtick', 'android.permission.CA`id`MERA'],
    ['semicolon', 'android.permission.CAMERA;reboot'],
    ['ampersand', 'android.permission.CA&MERA'],
    ['pipe', 'android.permission.CA|MERA'],
    ['newline', 'android.permission.CA\nMERA'],
    ['less-than', 'android.permission.CA<MERA'],
    ['greater-than', 'android.permission.CA>MERA'],
    ['opening parenthesis', 'android.permission.CA(MERA'],
    ['closing parenthesis', 'android.permission.CA)MERA'],
    ['asterisk', 'android.permission.CA*MERA'],
    ['question mark', 'android.permission.CA?MERA'],
    ['hash', 'android.permission.CA#MERA'],
    ['exclamation mark', 'android.permission.CA!MERA'],
    ['percent', 'android.permission.CA%MERA'],
    ['non-ASCII letter', 'android.permission.CÄMERA'],
  ])('rejects a name containing a %s', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it.each([
    ['empty string', ''],
    ['bare name', 'CAMERA'],
    ['leading dot', '.android.permission.CAMERA'],
    ['trailing dot', 'android.permission.CAMERA.'],
    ['two dots in a row', 'android..CAMERA'],
    ['dash inside a segment', 'android.permission.CA-MERA'],
    ['segment starting with a digit', 'android.1permission.CAMERA'],
    ['segment starting with an underscore', 'android._permission.CAMERA'],
    ['leading space', ' android.permission.CAMERA'],
    ['trailing space', 'android.permission.CAMERA '],
    ['trailing newline', 'android.permission.CAMERA\n'],
  ])('rejects %s', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('accepts a name of exactly 255 characters', () => {
    const raw = nameOfLength(255);
    expect(raw).toHaveLength(255);
    expect(PermissionName.parse(raw)).toBe(raw);
  });

  it('rejects a name of 256 characters', () => {
    const raw = nameOfLength(256);
    expect(raw).toHaveLength(256);
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('explains the rule and gives a valid example in the hint', () => {
    const error = rejection('android.permission.CA;MERA');
    expect(error.message).toBe('Invalid permission: "android.permission.CA;MERA"');
    expect(error.hint).toContain('dot-separated segments');
    expect(error.hint).toContain('android.permission.CAMERA');
  });

  it('does not echo an oversized input back in full', () => {
    const error = rejection(`android.permission.${'A'.repeat(5000)};b`);
    expect(error.message.length).toBeLessThan(120);
  });
});
