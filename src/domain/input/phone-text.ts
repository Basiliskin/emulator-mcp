import { DomainError } from '../shared/errors.js';

const MAX_LENGTH = 40;
const MAX_ECHOED_LENGTH = 80;

export const PHONE_TEXT_MAX_LENGTH = MAX_LENGTH;
export const PHONE_TEXT_RULE = `1 to ${MAX_LENGTH} characters of any kind`;

declare const phoneTextBrand: unique symbol;

export type PhoneText = string & { readonly [phoneTextBrand]: true };

export const PhoneText = {
  parse(raw: string): PhoneText {
    const length = [...raw].length;
    if (length < 1 || length > MAX_LENGTH) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid text: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use ${PHONE_TEXT_RULE}.`,
      );
    }
    return raw as PhoneText;
  },
};
