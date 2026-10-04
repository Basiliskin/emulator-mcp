import { DomainError } from '../shared/errors.js';

export type SwipeDuration = number;

export const DEFAULT_SWIPE_DURATION_MS = 300;
export const MIN_SWIPE_DURATION_MS = 1;
export const MAX_SWIPE_DURATION_MS = 5000;

export const SWIPE_DURATION_RULE = `a whole number of milliseconds from ${String(MIN_SWIPE_DURATION_MS)} to ${String(MAX_SWIPE_DURATION_MS)}; defaults to ${String(DEFAULT_SWIPE_DURATION_MS)} when omitted`;

export const SwipeDuration = {
  parse(raw?: number): SwipeDuration {
    if (raw === undefined) return DEFAULT_SWIPE_DURATION_MS;
    if (!Number.isInteger(raw) || raw < MIN_SWIPE_DURATION_MS || raw > MAX_SWIPE_DURATION_MS) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid duration_ms: ${String(raw)}`,
        `duration_ms must be ${SWIPE_DURATION_RULE}.`,
      );
    }
    return raw;
  },
};
