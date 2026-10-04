import { describe, expect, it } from 'vitest';
import { Selector } from './selector.js';
import { resolveTapTarget } from './tap-target.js';
import type { UiElement, UiTree } from './ui-tree.js';

const SCREEN = { width: 1080, height: 2400 };

function element(left: number, top: number, right: number, bottom: number, text = '', id = ''): UiElement {
  return { bounds: { left, top, right, bottom }, text, type: 'android.widget.TextView', id };
}

function tree(...elements: UiElement[]): UiTree {
  return { screenSize: SCREEN, elements };
}

function refusal(t: UiTree, selector: Selector): Error & { code?: string; hint?: string } {
  try {
    resolveTapTarget(t, selector);
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected a refusal');
}

describe('resolveTapTarget centre', () => {
  it('returns the centre of the Tap me button', () => {
    const tapMe = element(0, 210, 420, 336, 'Tap me');
    const result = resolveTapTarget(tree(element(0, 0, 1080, 2400), tapMe), Selector.parse({ text: 'Tap me' }));
    expect(result).toEqual({ element: tapMe, screenPoint: { x: 210, y: 273 } });
  });

  it('rounds a half pixel down', () => {
    const search = element(189, 143, 578, 214, 'Search Settings', 'com.android.settings:id/search_bar_title');
    expect(resolveTapTarget(tree(search), Selector.parse({ text: 'Search Settings' })).screenPoint).toEqual({ x: 383, y: 178 });
  });

  it('taps a centre on the last pixel of each axis and refuses one past it', () => {
    const last = element(1078, 2398, 1080, 2400, 'edge');
    expect(resolveTapTarget(tree(last), Selector.parse({ text: 'edge' })).screenPoint).toEqual({ x: 1079, y: 2399 });
    const pastWidth = element(1080, 100, 1082, 200, 'wide');
    expect(refusal(tree(pastWidth), Selector.parse({ text: 'wide' })).code).toBe('ELEMENT_NOT_FOUND');
    const pastHeight = element(100, 2400, 200, 2402, 'tall');
    expect(refusal(tree(pastHeight), Selector.parse({ text: 'tall' })).code).toBe('ELEMENT_NOT_FOUND');
  });

  it('refuses a negative centre', () => {
    const off = element(-300, -300, -100, -100, 'off');
    expect(refusal(tree(off), Selector.parse({ text: 'off' })).code).toBe('ELEMENT_NOT_FOUND');
  });
});

describe('resolveTapTarget matching', () => {
  const a = element(0, 0, 100, 100, 'A', 'x:id/a');
  const b = element(0, 100, 100, 200, 'B', 'x:id/b');

  it('matches by id only and by text plus id', () => {
    expect(resolveTapTarget(tree(a, b), Selector.parse({ id: 'x:id/b' })).element).toBe(b);
    expect(resolveTapTarget(tree(a, b), Selector.parse({ text: 'A', id: 'x:id/a' })).element).toBe(a);
  });

  it('refuses a text and id pair that no single UI Element holds', () => {
    expect(refusal(tree(a, b), Selector.parse({ text: 'A', id: 'x:id/b' })).code).toBe('ELEMENT_NOT_FOUND');
  });
});

describe('resolveTapTarget refusals', () => {
  it('names the Selector and the ui_dump hint when nothing matches', () => {
    const error = refusal(tree(element(0, 0, 10, 10, 'A')), Selector.parse({ text: 'Missing', id: 'x:id/m' }));
    expect(error.code).toBe('ELEMENT_NOT_FOUND');
    expect(error.message).toContain('"Missing"');
    expect(error.message).toContain('"x:id/m"');
    expect(error.hint).toContain('ui_dump');
    expect(error.hint).toContain('neither scrolls nor waits');
  });

  it('counts ten Matches but lists only five, each with text, id and Bounds', () => {
    const rows = Array.from({ length: 10 }, (_, i) => element(0, i * 100, 500, i * 100 + 90, `Row ${i}`, 'android:id/title'));
    const error = refusal(tree(...rows), Selector.parse({ id: 'android:id/title' }));
    expect(error.code).toBe('ELEMENT_NOT_UNIQUE');
    expect(error.message).toContain('10 UI Elements match');
    expect(error.message).toContain('nothing was tapped');
    expect(error.message).toContain('"Row 4"');
    expect(error.message).not.toContain('"Row 5"');
    expect(error.message).toContain('text "Row 0" id "android:id/title" [0,0][500,90]');
    expect(error.hint).toContain('both text and id');
    expect(error.hint).toContain('ui_tap');
  });

  it.each([2, 5])('lists all %i Matches when there are not more than five', (count) => {
    const rows = Array.from({ length: count }, (_, i) => element(0, i * 100, 500, i * 100 + 90, 'Same', `x:id/${i}`));
    const error = refusal(tree(...rows), Selector.parse({ text: 'Same' }));
    expect(error.code).toBe('ELEMENT_NOT_UNIQUE');
    expect(error.message).toContain(`${count} UI Elements match`);
    expect(error.message.match(/id "x:id\/\d"/g)).toHaveLength(count);
  });

  it('cuts a long text to 80 characters in the listing', () => {
    const long = 'L'.repeat(400);
    const error = refusal(tree(element(0, 0, 10, 10, long), element(0, 10, 10, 20, long)), Selector.parse({ text: long }));
    expect(error.message).toContain(JSON.stringify('L'.repeat(80)));
    expect(error.message).not.toContain('L'.repeat(81));
  });

  it('refuses inverted Bounds with a message that is not the no-match message', () => {
    const modes = element(221, 294, 350, 145, 'Modes', 'android:id/title');
    const error = refusal(tree(modes), Selector.parse({ text: 'Modes' }));
    expect(error.code).toBe('ELEMENT_NOT_FOUND');
    expect(error.message).toContain('no tappable area');
    expect(error.message).not.toContain('No UI Element matches');
  });

  it.each([
    ['zero width', element(500, 100, 500, 200, 'z')],
    ['zero height', element(100, 500, 200, 500, 'z')],
  ])('refuses %s even when its centre is on screen', (_label, zero) => {
    const error = refusal(tree(zero), Selector.parse({ text: 'z' }));
    expect(error.code).toBe('ELEMENT_NOT_FOUND');
    expect(error.message).toContain('no tappable area');
  });
});
