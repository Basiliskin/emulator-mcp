import type { AppId } from '../app/app-id.js';
import { DomainError } from '../shared/errors.js';

export const SECRET_KINDS = ['user', 'password', 'totp'] as const;

export type SecretKind = (typeof SECRET_KINDS)[number];

const PREFIX: Record<SecretKind, string> = {
  user: 'APP_USER_',
  password: 'APP_PASS_',
  totp: 'APP_TOTP_',
};
const MAX_ECHOED_LENGTH = 80;

declare const secretKeyBrand: unique symbol;

export type SecretKey = string & { readonly [secretKeyBrand]: true };

export const SecretKey = {
  of(appId: AppId, kind: string): SecretKey {
    const prefix = PREFIX[kind as SecretKind] as string | undefined;
    if (prefix === undefined || !Object.hasOwn(PREFIX, kind)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid secret kind: ${JSON.stringify(kind.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use one of: ${SECRET_KINDS.join(', ')}.`,
      );
    }
    if (appId.includes('_')) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `App id ${appId} contains '_', so its Secret variable name would be ambiguous with a dotted package`,
        'Secrets are supported only for app ids without underscores.',
      );
    }
    return `${prefix}${appId.toUpperCase().replaceAll('.', '_')}` as SecretKey;
  },
};
