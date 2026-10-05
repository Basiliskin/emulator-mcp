import type { SecretKey } from '../../domain/secret/secret-key.js';
import type { SecretStore } from '../../domain/secret/secret-store.js';

export class EnvironmentSecretStore implements SecretStore {
  constructor(private readonly environment: Readonly<Record<string, string | undefined>>) {}

  read(key: SecretKey): string | undefined {
    const value = this.environment[key];
    return value === undefined || value === '' ? undefined : value;
  }
}
