import { describe, expect, it } from 'vitest';
import { AppId } from '../app/app-id.js';
import { DomainError } from '../shared/errors.js';
import { SecretKey } from './secret-key.js';

describe('SecretKey.of', () => {
  it('derives the password variable name from the app id', () => {
    expect(SecretKey.of(AppId.parse('com.example.app'), 'password')).toBe('APP_PASS_COM_EXAMPLE_APP');
  });

  it('derives the user variable name from the app id', () => {
    expect(SecretKey.of(AppId.parse('com.example.app'), 'user')).toBe('APP_USER_COM_EXAMPLE_APP');
  });

  it('derives the totp variable name from the app id', () => {
    expect(SecretKey.of(AppId.parse('com.example.app'), 'totp')).toBe('APP_TOTP_COM_EXAMPLE_APP');
  });

  it('keeps digits and upper-cases letters', () => {
    expect(SecretKey.of(AppId.parse('com.app2.Foo9'), 'user')).toBe('APP_USER_COM_APP2_FOO9');
  });

  it('refuses an app id with an underscore because it would collide with a dotted one', () => {
    const error = (() => {
      try {
        SecretKey.of(AppId.parse('com.my_app'), 'password');
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
  });

  it('refuses an unknown kind', () => {
    const error = (() => {
      try {
        SecretKey.of(AppId.parse('com.example.app'), 'token');
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('INVALID_ARGUMENT');
  });

  it('refuses inherited object keys as a kind', () => {
    expect(() => SecretKey.of(AppId.parse('com.example.app'), 'constructor')).toThrow(DomainError);
  });
});
