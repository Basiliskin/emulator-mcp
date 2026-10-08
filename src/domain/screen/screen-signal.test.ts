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

  it.each(['com.android.systemui:id/clock', 'android:id/time'])('ignores the Volatile Part %s', (id) => {
    expect(screenSignalOf(tree(element('a'), element('10:01', id)))).toBe(screenSignalOf(tree(element('a'), element('10:02', id))));
    expect(screenSignalOf(tree(element('a'), element('10:01', id)))).toBe(screenSignalOf(tree(element('a'))));
  });

  it('differs when a sibling of a Volatile Part changes', () => {
    const clock = element('10:01', 'com.android.systemui:id/clock');
    expect(screenChanged(screenSignalOf(tree(clock, element('before'))), screenSignalOf(tree(clock, element('after'))))).toBe(true);
  });

  it('differs when a similar-looking id outside the Volatile Part list changes', () => {
    expect(screenChanged(screenSignalOf(tree(element('10:01', 'com.example:id/clock'))), screenSignalOf(tree(element('10:02', 'com.example:id/clock'))))).toBe(true);
    expect(screenChanged(screenSignalOf(tree(element('10:01', 'com.android.systemui:id/clock_label'))), screenSignalOf(tree(element('10:02', 'com.android.systemui:id/clock_label'))))).toBe(true);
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

describe('screen signal on Android is pinned', () => {
  it('keeps the digest of a fixed tree byte-identical', () => {
    expect(screenSignalOf(tree(element('a')))).toBe('71ede35d952b6d9071f09c4e6ed0b8ee99d4c22673a8d8a2111090243150599e');
  });
});
