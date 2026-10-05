import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { TotpSeed } from './totp-seed.js';

const RFC_SEED = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

const caught = (run: () => unknown): unknown => {
  try {
    run();
  } catch (e) {
    return e;
  }
};

describe('TotpSeed.codeAt', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('matches the RFC 6238 SHA-1 vector at %i s', (seconds, code) => {
    expect(TotpSeed.codeAt(TotpSeed.parse(RFC_SEED), seconds * 1000)).toBe(code);
  });

  it('changes exactly at a step boundary', () => {
    const seed = TotpSeed.parse(RFC_SEED);
    expect(TotpSeed.codeAt(seed, 59_999)).toBe('287082');
    expect(TotpSeed.codeAt(seed, 60_000)).not.toBe('287082');
    expect(TotpSeed.codeAt(seed, 30_000)).toBe(TotpSeed.codeAt(seed, 59_999));
  });
});

describe('TotpSeed.msUntilNextStep', () => {
  it('returns the time left in the current step', () => {
    expect(TotpSeed.msUntilNextStep(59_999)).toBe(1);
    expect(TotpSeed.msUntilNextStep(60_000)).toBe(30_000);
    expect(TotpSeed.msUntilNextStep(45_000)).toBe(15_000);
  });
});

describe('TotpSeed.parse', () => {
  const canonical = TotpSeed.parse(RFC_SEED);

  it.each([
    ['lower-case', RFC_SEED.toLowerCase()],
    ['space-separated', 'GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ'],
    ['hyphenated', 'GEZDGNBV-GY3TQOJQ-GEZDGNBV-GY3TQOJQ'],
    ['padded', `${RFC_SEED}====`],
  ])('accepts a %s seed as the canonical bytes', (_name, text) => {
    expect(Buffer.from(TotpSeed.parse(text)).equals(Buffer.from(canonical))).toBe(true);
  });

  it('decodes base32 to the ASCII bytes of the RFC key', () => {
    expect(Buffer.from(canonical).toString('ascii')).toBe('12345678901234567890');
  });

  it.each([
    ['empty', ''],
    ['too short', 'GEZDGNBVGY3TQOJ'],
    ['containing 1', 'GEZDGNBVGY3TQOJ1'],
    ['containing 8', 'GEZDGNBVGY3TQOJ8'],
    ['containing 0', 'GEZDGNBVGY3TQOJ0'],
    ['containing 9', 'GEZDGNBVGY3TQOJ9'],
    ['containing a non-ASCII letter', 'GEZDGNBVGY3TQOJß'],
  ])('refuses a %s seed with INVALID_ARGUMENT that does not echo it', (_name, text) => {
    const error = caught(() => TotpSeed.parse(text));
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
    if (text.length > 0) {
      expect(String(error)).not.toContain(text);
      expect((error as DomainError).hint ?? '').not.toContain(text);
    }
  });
});
