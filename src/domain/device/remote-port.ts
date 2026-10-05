import { DomainError } from '../shared/errors.js';
import { DeviceId } from './device-id.js';
import type { Host } from './remote-host.js';

const MAX_PORT = 65535;
const DIGITS = /^[0-9]{1,5}$/;

export const PORT_RULE = `a whole number from 1 to ${MAX_PORT}`;

declare const portBrand: unique symbol;

export type Port = number & { readonly [portBrand]: true };

export const Port = {
  parse(raw: number | string): Port {
    const value = typeof raw === 'string' ? (DIGITS.test(raw) ? Number(raw) : Number.NaN) : raw;
    if (!Number.isInteger(value) || value < 1 || value > MAX_PORT) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid port: ${JSON.stringify(raw)}`,
        `Use ${PORT_RULE}, e.g. 5555.`,
      );
    }
    return value as Port;
  },
};

export function remoteAddress(host: Host, port: Port): DeviceId {
  return DeviceId.parse(`${host}:${port}`);
}
