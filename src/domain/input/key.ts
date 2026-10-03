import { DomainError } from '../shared/errors.js';

export const KEY_NAMES = ['back', 'home', 'enter', 'delete', 'app_switch', 'power', 'volume_up', 'volume_down'] as const;

export type Key = (typeof KEY_NAMES)[number];

const MAX_ECHOED_LENGTH = 80;

export const Key = {
  parse(raw: string): Key {
    const key = KEY_NAMES.find((name) => name === raw);
    if (key === undefined) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid key: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use one of: ${KEY_NAMES.join(', ')}.`,
      );
    }
    return key;
  },
};
