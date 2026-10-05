import { createHmac } from 'node:crypto';
import { DomainError } from '../shared/errors.js';

const STEP_MS = 30_000;
const DIGITS = 6;
const MIN_SEED_CHARS = 16;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

declare const totpSeedBrand: unique symbol;

export type TotpSeed = Uint8Array & { readonly [totpSeedBrand]: true };

function decodeBase32(text: string): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text) {
    buffer = (buffer << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(bytes);
}

export const TotpSeed = {
  parse(text: string): TotpSeed {
    const stripped = text.replace(/[\s-]/g, '').replace(/=+$/, '');
    if (stripped.length < MIN_SEED_CHARS || !/^[A-Za-z2-7]+$/.test(stripped)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        'The value is not a valid TOTP seed',
        `Use the base32 text key from the service's two-factor setup screen (at least ${MIN_SEED_CHARS} characters of A-Z and 2-7).`,
      );
    }
    return decodeBase32(stripped.toUpperCase()) as TotpSeed;
  },

  codeAt(seed: TotpSeed, epochMs: number): string {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(epochMs / STEP_MS)));
    const hmac = createHmac('sha1', seed).update(counter).digest();
    const offset = hmac[hmac.length - 1]! & 0x0f;
    const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
    return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
  },

  msUntilNextStep(epochMs: number): number {
    return STEP_MS - (epochMs % STEP_MS);
  },
};
