import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { StoreAppReference } from './store-app-reference.js';

const PAGE_URL = 'itms-apps://apps.apple.com/app/id6753717048';

function rejection(raw: string): DomainError {
  try {
    StoreAppReference.parse(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    return error as DomainError;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to be rejected`);
}

describe('StoreAppReference.parse', () => {
  it.each([
    ['numeric id', '6753717048'],
    ['link with country and name (probe A3)', 'https://apps.apple.com/us/app/plank/id6753717048'],
    ['short link (probe A2)', 'https://apps.apple.com/app/id6753717048'],
    ['link with a query', 'https://apps.apple.com/us/app/plank/id6753717048?l=de'],
  ])('accepts a %s and opens the itms-apps page the probe chose', (_name, raw) => {
    expect(StoreAppReference.parse(raw)).toEqual({ id: '6753717048', pageUrl: PAGE_URL });
  });

  it.each([
    ['empty string', ''],
    ['non-numeric id', 'abc'],
    ['id0 as digits', '0'],
    ['id0 in a link', 'https://apps.apple.com/app/id0'],
    ['leading zero', '0123'],
    ['non-numeric link id (probe A6)', 'https://apps.apple.com/app/idabc'],
    ['another host', 'https://example.com/app/id6753717048'],
    ['lookalike host', 'https://apps.apple.com.evil.test/app/id6753717048'],
    ['plain http', 'http://apps.apple.com/app/id6753717048'],
    ['id with trailing text', 'https://apps.apple.com/app/id6753717048x'],
    ['link with no id', 'https://apps.apple.com/us/app/plank'],
    ['digits with a space', '6753717048 '],
  ])('rejects %s with INVALID_ARGUMENT', (_name, raw) => {
    expect(rejection(raw).code).toBe('INVALID_ARGUMENT');
  });

  it('explains the accepted forms in the hint', () => {
    const error = rejection('plank');
    expect(error.message).toBe('Invalid App Store app: "plank"');
    expect(error.hint).toContain('numeric App Store id');
    expect(error.hint).toContain('apps.apple.com');
  });

  it('does not echo an oversized input back in full', () => {
    const raw = 'x'.repeat(5000);
    expect(rejection(raw).message).toBe(`Invalid App Store app: ${JSON.stringify(raw.slice(0, 80))}`);
  });
});
