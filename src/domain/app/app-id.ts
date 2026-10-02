import { DomainError } from '../shared/errors.js';

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const MAX_LENGTH = 255;
const MAX_ECHOED_LENGTH = 80;

declare const appIdBrand: unique symbol;

export type AppId = string & { readonly [appIdBrand]: true };

export const AppId = {
  parse(raw: string): AppId {
    if (raw.length > MAX_LENGTH || !PACKAGE_NAME.test(raw)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid app id: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most ${MAX_LENGTH} characters in total, e.g. com.example.app.`,
      );
    }
    return raw as AppId;
  },
};
