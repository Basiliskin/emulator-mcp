import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { Host, HOST_RULE } from './remote-host.js';

describe('Host.parse', () => {
  it.each(['localhost', 'emu-1.example.com', '192.168.1.10', 'a'.repeat(63)])('accepts %s', (raw) => {
    expect(Host.parse(raw)).toBe(raw);
  });

  it.each([
    ['empty', ''],
    ['leading dash', '-oProxyCommand'],
    ['leading dash in a later label', 'a.-b'],
    ['space', 'a b'],
    ['semicolon', 'ok.host;rm -rf'],
    ['ampersand', 'a&b'],
    ['pipe', 'a|b'],
    ['dollar', '$(whoami)'],
    ['backtick', '`id`'],
    ['single quote', "a'b"],
    ['double quote', 'a"b'],
    ['newline', 'a\nb'],
    ['trailing newline', 'host\n'],
    ['colon', 'host:5555'],
    ['slash', 'host/path'],
    ['empty label', 'a..b'],
    ['trailing dot', 'a.'],
    ['label over 63 characters', 'a'.repeat(64)],
    ['total over 253 characters', Array.from({ length: 5 }, () => 'a'.repeat(60)).join('.')],
  ])('rejects %s with INVALID_ARGUMENT and the rule as hint', (_label, raw) => {
    expect.assertions(3);
    try {
      Host.parse(raw);
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
      expect((error as DomainError).hint).toContain(HOST_RULE);
    }
  });
});
