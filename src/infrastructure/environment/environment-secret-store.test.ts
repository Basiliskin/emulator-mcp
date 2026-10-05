import { describe, expect, it } from 'vitest';
import { AppId } from '../../domain/app/app-id.js';
import { SecretKey } from '../../domain/secret/secret-key.js';
import { EnvironmentSecretStore } from './environment-secret-store.js';

const VALUE = 'hunter2-test-value';
const key = SecretKey.of(AppId.parse('com.example.app'), 'password');

describe('EnvironmentSecretStore', () => {
  it('reads the value of the named variable', () => {
    expect(new EnvironmentSecretStore({ APP_PASS_COM_EXAMPLE_APP: VALUE }).read(key)).toBe(VALUE);
  });

  it('treats a missing variable as not set', () => {
    expect(new EnvironmentSecretStore({}).read(key)).toBeUndefined();
  });

  it('treats an empty variable the same as a missing one', () => {
    expect(new EnvironmentSecretStore({ APP_PASS_COM_EXAMPLE_APP: '' }).read(key)).toBeUndefined();
  });

  it('does not read a variable of another app', () => {
    expect(new EnvironmentSecretStore({ APP_PASS_COM_OTHER_APP: VALUE }).read(key)).toBeUndefined();
  });

  it('keeps the value out of any error raised for a bad name', () => {
    const environment = { APP_PASS_COM_MY_APP: VALUE };
    let message = '';
    try {
      SecretKey.of(AppId.parse('com.my_app'), 'password');
    } catch (e) {
      message = String(e);
    }
    expect(new EnvironmentSecretStore(environment).read(key)).toBeUndefined();
    expect(message).not.toContain(VALUE);
  });
});
