import { describe, expect, it } from 'vitest';
import { Selector, SELECTOR_MAX_LENGTH, SELECTOR_RULE } from './selector.js';
import type { UiElement } from './ui-tree.js';

const bounds = { left: 0, top: 210, right: 420, bottom: 336 };
const tapMe: UiElement = { bounds, text: 'Tap me', type: 'android.widget.Button', id: '' };
const title: UiElement = { bounds, text: 'Notifications', type: 'android.widget.TextView', id: 'android:id/title' };

function refusal(input: { text?: string; id?: string }): Error & { code?: string; hint?: string } {
  try {
    Selector.parse(input);
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected a refusal');
}

describe('Selector.parse', () => {
  it.each([
    ['neither field', {}],
    ['an empty text', { text: '' }],
    ['an empty id', { id: '' }],
    ['an empty text beside a valid id', { text: '', id: 'android:id/title' }],
    ['an empty id beside a valid text', { text: 'Tap me', id: '' }],
    ['a 501-character text', { text: 'a'.repeat(SELECTOR_MAX_LENGTH + 1) }],
    ['a 501-character id', { id: 'a'.repeat(SELECTOR_MAX_LENGTH + 1) }],
  ])('refuses %s with INVALID_ARGUMENT and the rule in the hint', (_label, input) => {
    const error = refusal(input);
    expect(error.code).toBe('INVALID_ARGUMENT');
    expect(error.hint).toContain(SELECTOR_RULE);
  });

  it('accepts 1-character and 500-character values', () => {
    expect(() => Selector.parse({ text: 'a' })).not.toThrow();
    expect(() => Selector.parse({ text: 'a'.repeat(SELECTOR_MAX_LENGTH) })).not.toThrow();
    expect(() => Selector.parse({ id: 'a'.repeat(SELECTOR_MAX_LENGTH) })).not.toThrow();
  });

  it('echoes a long raw value cut to 80 characters', () => {
    const error = refusal({ text: 'x'.repeat(SELECTOR_MAX_LENGTH + 1) });
    expect(error.message).toBe(`Invalid text: ${JSON.stringify('x'.repeat(80))}`);
  });
});

describe('Selector.matches', () => {
  it('matches by text only, whatever the id is', () => {
    expect(Selector.parse({ text: 'Tap me' }).matches(tapMe)).toBe(true);
    expect(Selector.parse({ text: 'Tap me' }).matches(title)).toBe(false);
  });

  it('matches by id only, whatever the text is, including an empty text', () => {
    const emptyText: UiElement = { ...title, text: '' };
    expect(Selector.parse({ id: 'android:id/title' }).matches(title)).toBe(true);
    expect(Selector.parse({ id: 'android:id/title' }).matches(emptyText)).toBe(true);
  });

  it('requires both fields to equal when both are given', () => {
    const both = Selector.parse({ text: 'Notifications', id: 'android:id/title' });
    expect(both.matches(title)).toBe(true);
    expect(both.matches({ ...title, id: 'android:id/summary' })).toBe(false);
    expect(both.matches({ ...title, text: 'Sound' })).toBe(false);
  });

  it('compares case-sensitively and whole-string without trimming', () => {
    expect(Selector.parse({ text: 'tap me' }).matches(tapMe)).toBe(false);
    expect(Selector.parse({ text: ' Tap me ' }).matches(tapMe)).toBe(false);
    expect(Selector.parse({ text: 'Tap' }).matches(tapMe)).toBe(false);
    expect(Selector.parse({ id: 'title' }).matches(title)).toBe(false);
  });
});
