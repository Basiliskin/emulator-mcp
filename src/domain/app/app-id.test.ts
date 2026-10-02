import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { AppId } from './app-id.js';

function rejection(raw: string): DomainError {
  try {
    AppId.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to be rejected`);
}

function identifierOfLength(length: number): string {
  return `com.${'a'.repeat(length - 4)}`;
}

describe('AppId.parse', () => {
  it.each(['com.android.settings', 'com.example.app_1', 'a.b', 'Com.Example.MyApp'])('accepts %s', (raw) => {
    expect(AppId.parse(raw)).toBe(raw);
  });

  it.each([
    ['space', 'com.example.a b'],
    ['single quote', "com.example.a'b"],
    ['double quote', 'com.example.a"b'],
    ['backslash', 'com.example.a\\b'],
    ['opening parenthesis', 'com.example.a(b'],
    ['closing parenthesis', 'com.example.a)b'],
    ['dollar', 'com.example.a$b'],
    ['backtick', 'com.example.a`b'],
    ['semicolon', 'com.example.a;b'],
    ['ampersand', 'com.example.a&b'],
    ['pipe', 'com.example.a|b'],
    ['less-than', 'com.example.a<b'],
    ['greater-than', 'com.example.a>b'],
    ['newline', 'com.example.a\nb'],
    ['asterisk', 'com.example.a*b'],
    ['question mark', 'com.example.a?b'],
    ['hash', 'com.example.a#b'],
    ['non-ASCII letter', 'com.example.äb'],
  ])('rejects an identifier containing a %s', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it.each([
    ['empty string', ''],
    ['single segment', 'settings'],
    ['leading dash', '-com.example.app'],
    ['dash inside a segment', 'com.example.my-app'],
    ['leading dot', '.com.example.app'],
    ['trailing dot', 'com.example.app.'],
    ['two dots in a row', 'com..example'],
    ['segment starting with a digit', 'com.1example.app'],
    ['segment starting with an underscore', 'com._example.app'],
    ['leading space', ' com.example.app'],
    ['trailing space', 'com.example.app '],
    ['trailing newline', 'com.example.app\n'],
    ['newline before a dot', 'com.example\n.app'],
    ['valid identifier followed by a command', 'com.example.app;reboot'],
  ])('rejects %s', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('accepts an identifier of exactly 255 characters', () => {
    const raw = identifierOfLength(255);
    expect(raw).toHaveLength(255);
    expect(AppId.parse(raw)).toBe(raw);
  });

  it('rejects an identifier of 256 characters', () => {
    const raw = identifierOfLength(256);
    expect(raw).toHaveLength(256);
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('explains the rule and gives a valid example in the hint', () => {
    const error = rejection('com.example.a;b');
    expect(error.message).toBe('Invalid app id: "com.example.a;b"');
    expect(error.hint).toContain('dot-separated segments');
    expect(error.hint).toContain('com.example.app');
  });

  it('does not echo an oversized input back in full', () => {
    const error = rejection(`com.example.${'a'.repeat(5000)};b`);
    expect(error.message.length).toBeLessThan(120);
  });
});
