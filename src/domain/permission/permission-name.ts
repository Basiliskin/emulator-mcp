import { DomainError } from '../shared/errors.js';

const PERMISSION_NAME = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const MAX_LENGTH = 255;
const MAX_ECHOED_LENGTH = 80;

declare const permissionNameBrand: unique symbol;

export type PermissionName = string & { readonly [permissionNameBrand]: true };

export const PermissionName = {
  parse(raw: string): PermissionName {
    if (raw.length > MAX_LENGTH || !PERMISSION_NAME.test(raw)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid permission: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use a fully qualified name: two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most ${MAX_LENGTH} characters in total, e.g. android.permission.CAMERA.`,
      );
    }
    return raw as PermissionName;
  },
};
