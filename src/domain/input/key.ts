import { DomainError } from '../shared/errors.js';

export const KEY_NAMES = ['back', 'home', 'enter', 'delete', 'app_switch', 'power', 'volume_up', 'volume_down'] as const;

export type Key = (typeof KEY_NAMES)[number];

// Hardware buttons Appium's iOS driver can press on a real iPhone; back, enter, delete, app_switch and power have no equivalent and are refused.
export const PHYSICAL_DEVICE_KEY_NAMES = ['home', 'volume_up', 'volume_down'] as const satisfies readonly Key[];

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

export function isOnPhysicalDevice(key: Key): boolean {
  return (PHYSICAL_DEVICE_KEY_NAMES as readonly Key[]).includes(key);
}
