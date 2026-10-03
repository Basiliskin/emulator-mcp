import { DomainError } from '../shared/errors.js';

export const PERMISSION_ACTIONS = ['grant', 'revoke'] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

const MAX_ECHOED_LENGTH = 80;

export const PermissionAction = {
  parse(raw: string): PermissionAction {
    const action = PERMISSION_ACTIONS.find((name) => name === raw);
    if (action === undefined) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid action: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`,
        `Use one of: ${PERMISSION_ACTIONS.join(', ')}.`,
      );
    }
    return action;
  },
};
