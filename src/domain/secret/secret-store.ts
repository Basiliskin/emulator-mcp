import type { SecretKey } from './secret-key.js';

export interface SecretStore {
  read(key: SecretKey): string | undefined;
}
