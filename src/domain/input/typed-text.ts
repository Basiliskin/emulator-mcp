import { DomainError } from '../shared/errors.js';

// Rule from input-text-quoted-probe.json: every allowed class is a case in basis.allowedAllSurvive
// (letters-lower … exclamation, plus the inject-* cases); ' [ ] { } ^ were rejectedNotSurviving or
// rejectedNotProbed, %s is percent-s-literal, non-ASCII is non-ascii, newline is inject-newline.
const ALLOWED = /^[A-Za-z0-9 @.\-_+=,:/~"\\$`;&|()<>*?#!%]+$/;
const MAX_LENGTH = 40;
const MAX_ECHOED_LENGTH = 80;

export const TYPED_TEXT_MAX_LENGTH = MAX_LENGTH;
export const TYPED_TEXT_RULE = `1 to ${MAX_LENGTH} printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ " \\ $ \` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters`;

declare const typedTextBrand: unique symbol;

export type TypedText = string & { readonly [typedTextBrand]: true };

export const TypedText = {
  parse(raw: string): TypedText {
    if (raw.length > MAX_LENGTH || !ALLOWED.test(raw) || raw.includes('%s')) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid text: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use ${TYPED_TEXT_RULE}, e.g. user@example.com.`,
      );
    }
    return raw as TypedText;
  },
};
