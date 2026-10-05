import { DomainError } from '../shared/errors.js';

const MAX_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;
const LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;
const MAX_ECHOED_LENGTH = 80;

export const HOST_RULE = `a hostname or IPv4 address: dot-separated labels of letters, digits and '-' (a label starts and ends with a letter or digit, at most ${MAX_LABEL_LENGTH} characters), at most ${MAX_LENGTH} characters in all; no port, scheme, path, spaces or shell characters`;

declare const hostBrand: unique symbol;

export type Host = string & { readonly [hostBrand]: true };

export const Host = {
  parse(raw: string): Host {
    const valid = raw.length > 0 && raw.length <= MAX_LENGTH && raw.split('.').every(isLabel);
    if (!valid) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid host: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use ${HOST_RULE}, e.g. 192.168.1.10 or emu.example.com.`,
      );
    }
    return raw as Host;
  },
};

function isLabel(label: string): boolean {
  return label.length <= MAX_LABEL_LENGTH && LABEL.test(label);
}
