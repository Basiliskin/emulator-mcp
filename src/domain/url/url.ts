import { DomainError } from '../shared/errors.js';

// Rule from am-start-view-quoted-probe.json (form single-escaped): every case in
// rule.basis.allowedAllSurvive survived read-back, so printable ASCII and newline are allowed;
// non-ascii, other control characters and the empty URL are rule.basis.rejectedNotProbed.
const ALLOWED = /^[\x20-\x7e\n]+$/;
const MAX_LENGTH = 2048;
const MAX_ECHOED_LENGTH = 80;

export const URL_MAX_LENGTH = MAX_LENGTH;
export const URL_RULE = `1 to ${MAX_LENGTH} characters, printable ASCII (space to ~) or newline, with at least one character that is not whitespace; no non-ASCII or other control characters. The URL is delivered exactly as given: it is never escaped or encoded for you`;

declare const urlBrand: unique symbol;

export type Url = string & { readonly [urlBrand]: true };

export const Url = {
  parse(raw: string): Url {
    if (raw.length > MAX_LENGTH || raw.trim() === '' || !ALLOWED.test(raw)) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid url: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use ${URL_RULE}, e.g. https://example.com/a?b=1#c.`,
      );
    }
    return raw as Url;
  },
};
