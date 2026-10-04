import { describe, expect, it } from 'vitest';
import type { UiElement, UiTree } from '../ui/ui-tree.js';
import {
  DEFAULT_POLL_INTERVAL_MS,
  DEFAULT_TIMEOUT_MS,
  MAX_TIMEOUT_MS,
  MIN_POLL_INTERVAL_MS,
  parseWaitLimits,
  POLL_INTERVAL_MS_RULE,
  screenChanged,
  screenSignalOf,
  TIMEOUT_MS_RULE,
} from './screen-signal.js';

function element(text: string, id = 'a'): UiElement {
  return { bounds: { left: 0, top: 0, right: 10, bottom: 10 }, text, type: 'android.widget.TextView', id };
}

function tree(...elements: UiElement[]): UiTree {
  return { screenSize: { width: 1080, height: 2400 }, elements };
}

describe('screen signal', () => {
  it('is identical for identical trees', () => {
    expect(screenSignalOf(tree(element('a')))).toBe(screenSignalOf(tree(element('a'))));
    expect(screenChanged(screenSignalOf(tree(element('a'))), screenSignalOf(tree(element('a'))))).toBe(false);
  });

  it('differs when an element text differs', () => {
    expect(screenChanged(screenSignalOf(tree(element('before'))), screenSignalOf(tree(element('after'))))).toBe(true);
  });

  it('differs when an element is added', () => {
    expect(screenChanged(screenSignalOf(tree(element('a'))), screenSignalOf(tree(element('a'), element('b', 'b'))))).toBe(true);
  });

  it('ignores the screen size, which is not part of the signal', () => {
    const other: UiTree = { ...tree(element('a')), screenSize: { width: 1, height: 1 } };
    expect(screenSignalOf(other)).toBe(screenSignalOf(tree(element('a'))));
  });
});

describe('parseWaitLimits', () => {
  it('uses the defaults', () => {
    expect(parseWaitLimits({})).toEqual({ timeoutMs: DEFAULT_TIMEOUT_MS, pollIntervalMs: DEFAULT_POLL_INTERVAL_MS });
  });

  it('accepts the exact minimum and maximum', () => {
    expect(parseWaitLimits({ timeoutMs: MIN_POLL_INTERVAL_MS })).toEqual({ timeoutMs: 500, pollIntervalMs: 500 });
    expect(parseWaitLimits({ timeoutMs: MAX_TIMEOUT_MS, pollIntervalMs: MIN_POLL_INTERVAL_MS })).toEqual({ timeoutMs: 25_000, pollIntervalMs: 500 });
    expect(parseWaitLimits({ timeoutMs: 1000, pollIntervalMs: 1000 })).toEqual({ timeoutMs: 1000, pollIntervalMs: 1000 });
  });

  it.each([0, -1, 499, 1.5, Number.NaN, MAX_TIMEOUT_MS + 1])('rejects timeout_ms %s with the rule', (timeoutMs) => {
    expect(() => parseWaitLimits({ timeoutMs })).toThrowError(expect.objectContaining({ code: 'INVALID_ARGUMENT', hint: expect.stringContaining(TIMEOUT_MS_RULE) as string }) as Error);
  });

  it.each([0, -1, 499, 1.5, Number.NaN, 5001])('rejects poll_interval_ms %s with the rule', (pollIntervalMs) => {
    expect(() => parseWaitLimits({ timeoutMs: 5000, pollIntervalMs })).toThrowError(expect.objectContaining({ code: 'INVALID_ARGUMENT', hint: expect.stringContaining(POLL_INTERVAL_MS_RULE) as string }) as Error);
  });
});
