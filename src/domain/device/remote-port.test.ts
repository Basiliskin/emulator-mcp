import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { Host } from './remote-host.js';
import { Port, PORT_RULE, remoteAddress } from './remote-port.js';

describe('Port.parse', () => {
  it.each([1, 5555, 65535, '5555'])('accepts %s', (raw) => {
    expect(Port.parse(raw)).toBe(Number(raw));
  });

  it.each([
    ['zero', 0],
    ['above range', 65536],
    ['negative', -1],
    ['fraction', 1.5],
    ['NaN', Number.NaN],
    ['trailing characters', '5555abc'],
    ['empty string', ''],
    ['signed string', '-1'],
    ['padded string', ' 5555'],
  ])('rejects %s with INVALID_ARGUMENT and the rule as hint', (_label, raw) => {
    expect.assertions(3);
    try {
      Port.parse(raw);
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
      expect((error as DomainError).hint).toContain(PORT_RULE);
    }
  });
});

describe('remoteAddress', () => {
  it('joins a validated Host and Port into a host:port Address', () => {
    expect(remoteAddress(Host.parse('10.0.0.5'), Port.parse(5555))).toBe('10.0.0.5:5555');
  });
});
