import { DomainError } from '../shared/errors.js';

const SUFFIX = '.apk';
const MAX_LENGTH = 1024;
const MAX_ECHOED_LENGTH = 80;

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}

declare const appPackageFileBrand: unique symbol;

export type AppPackageFile = string & { readonly [appPackageFileBrand]: true };

export const AppPackageFile = {
  parse(raw: string): AppPackageFile {
    if (
      raw.length > MAX_LENGTH ||
      !raw.startsWith('/') ||
      !raw.endsWith(SUFFIX) ||
      hasControlCharacter(raw)
    ) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid app package file: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        'Pass the absolute path of an .apk file on the machine running this server, for example /Users/me/app/build/app-debug.apk.',
      );
    }
    return raw as AppPackageFile;
  },
};
