import { DomainError } from '../shared/errors.js';

const STORE_HOST = 'apps.apple.com';
const ID_SEGMENT = /^id([1-9][0-9]{0,19})$/;
const NUMERIC_ID = /^[1-9][0-9]{0,19}$/;
const MAX_ECHOED_LENGTH = 80;

export interface StoreAppReference {
  readonly id: string;
  readonly pageUrl: string;
}

function invalid(raw: string): DomainError {
  return new DomainError(
    'INVALID_ARGUMENT',
    `Invalid App Store app: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
    'Pass the numeric App Store id (for example 6753717048) or an apps.apple.com link that contains id<digits>, for example https://apps.apple.com/us/app/plank/id6753717048.',
  );
}

function idFromLink(raw: string): string | undefined {
  let link: URL;
  try {
    link = new URL(raw);
  } catch {
    return undefined;
  }
  if (link.protocol !== 'https:' || link.hostname !== STORE_HOST) return undefined;
  const segments = link.pathname.split('/').filter((segment) => segment !== '');
  return segments.map((segment) => ID_SEGMENT.exec(segment)?.[1]).find((id) => id !== undefined);
}

export const StoreAppReference = {
  parse(raw: string): StoreAppReference {
    const id = NUMERIC_ID.test(raw) ? raw : idFromLink(raw);
    if (id === undefined) throw invalid(raw);
    return { id, pageUrl: `itms-apps://${STORE_HOST}/app/id${id}` };
  },
};
