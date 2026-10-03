import { describe, expect, it } from 'vitest';
import { DomainError } from '../shared/errors.js';
import { PERMISSION_ACTIONS, PermissionAction } from './permission-action.js';

const HINT = 'Use one of: grant, revoke.';

describe('PermissionAction', () => {
  it('lists exactly grant and revoke', () => {
    expect(PERMISSION_ACTIONS).toEqual(['grant', 'revoke']);
  });

  it.each(PERMISSION_ACTIONS)('accepts %s', (name) => {
    expect(PermissionAction.parse(name)).toBe(name);
  });

  it.each(['', 'GRANT', ' grant', 'grant ', 'allow', 'deny', 'grant;revoke'])('rejects %j', (raw) => {
    expect(() => PermissionAction.parse(raw)).toThrow(DomainError);
    expect(() => PermissionAction.parse(raw)).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT', hint: HINT }));
  });

  it('echoes only the first 80 characters of a rejected action, JSON-quoted', () => {
    expect(() => PermissionAction.parse('x'.repeat(200))).toThrow(expect.objectContaining({ message: `Invalid action: ${JSON.stringify('x'.repeat(80))}` }));
  });
});
