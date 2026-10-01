import { DomainError } from '../shared/errors.js';

const SAFE_DEVICE_ID = /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/;

declare const deviceIdBrand: unique symbol;

export type DeviceId = string & { readonly [deviceIdBrand]: true };

export const DeviceId = {
  parse(raw: string): DeviceId {
    if (!SAFE_DEVICE_ID.test(raw)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid device id: ${JSON.stringify(raw)}`,
        "Use a device id returned by device_list (letters, digits, '.', '_', ':' and '-', not starting with '-').",
      );
    }
    return raw as DeviceId;
  },
};
