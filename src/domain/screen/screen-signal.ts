import { createHash } from 'node:crypto';
import { DomainError } from '../shared/errors.js';
import type { Bounds, UiTree } from '../ui/ui-tree.js';

export type ScreenSignal = string & { readonly __screenSignal: true };

const VOLATILE_PART_IDS: ReadonlySet<string> = new Set(['com.android.systemui:id/clock', 'android:id/time']);

const STATUS_BAR_TYPE = 'XCUIElementTypeStatusBar';

const lies = (inner: Bounds, outer: Bounds): boolean =>
  inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;

export function screenSignalOf(tree: UiTree): ScreenSignal {
  const statusBars = tree.elements.filter(({ type }) => type === STATUS_BAR_TYPE).map(({ bounds }) => bounds);
  const elements = tree.elements
    .filter(({ id }) => !VOLATILE_PART_IDS.has(id))
    .filter(({ bounds }) => !statusBars.some((bar) => lies(bounds, bar)))
    .map(({ bounds, text, type, id }) => ({ bounds, text, type, id }));
  return createHash('sha256').update(JSON.stringify(elements)).digest('hex') as ScreenSignal;
}

export function screenChanged(baseline: ScreenSignal, current: ScreenSignal): boolean {
  return baseline !== current;
}

export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_TIMEOUT_MS = 25_000;
export const DEFAULT_POLL_INTERVAL_MS = 2_500;
export const MIN_POLL_INTERVAL_MS = 500;

export const TIMEOUT_MS_RULE = `a whole number of milliseconds from ${String(MIN_POLL_INTERVAL_MS)} to ${String(MAX_TIMEOUT_MS)} that the wait may last`;
export const POLL_INTERVAL_MS_RULE = `a whole number of milliseconds from ${String(MIN_POLL_INTERVAL_MS)} up to timeout_ms, the pause between two screen reads`;

export interface WaitLimits {
  readonly timeoutMs: number;
  readonly pollIntervalMs: number;
}

export function parseWaitLimits(raw: { timeoutMs?: number | undefined; pollIntervalMs?: number | undefined }): WaitLimits {
  const timeoutMs = raw.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < MIN_POLL_INTERVAL_MS || timeoutMs > MAX_TIMEOUT_MS) {
    throw new DomainError('INVALID_ARGUMENT', `Invalid timeout_ms: ${String(timeoutMs)}`, `Pass timeout_ms as ${TIMEOUT_MS_RULE}, or leave it out for ${String(DEFAULT_TIMEOUT_MS)}.`);
  }
  const pollIntervalMs = raw.pollIntervalMs ?? Math.min(DEFAULT_POLL_INTERVAL_MS, timeoutMs);
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < MIN_POLL_INTERVAL_MS || pollIntervalMs > timeoutMs) {
    throw new DomainError('INVALID_ARGUMENT', `Invalid poll_interval_ms: ${String(pollIntervalMs)}`, `Pass poll_interval_ms as ${POLL_INTERVAL_MS_RULE}, or leave it out.`);
  }
  return { timeoutMs, pollIntervalMs };
}
