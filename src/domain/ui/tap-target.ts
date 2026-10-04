import { DomainError } from '../shared/errors.js';
import type { ScreenPoint } from '../input/screen-point.js';
import type { Selector } from './selector.js';
import type { UiElement, UiTree } from './ui-tree.js';

const MAX_LISTED = 5;
const MAX_LISTED_TEXT = 80;
const NOT_FOUND_HINT = 'Call ui_dump to see what is on screen; this Tool neither scrolls nor waits.';
const NOT_UNIQUE_HINT = 'Give both text and id, or tap the centre of the wanted Bounds with ui_tap.';

export interface TapTarget {
  readonly element: UiElement;
  readonly screenPoint: ScreenPoint;
}

function boundsText({ left, top, right, bottom }: UiElement['bounds']): string {
  return `[${left},${top}][${right},${bottom}]`;
}

function listing(element: UiElement): string {
  const text = JSON.stringify(element.text.slice(0, MAX_LISTED_TEXT));
  const id = JSON.stringify(element.id.slice(0, MAX_LISTED_TEXT));
  return `text ${text} id ${id} ${boundsText(element.bounds)}`;
}

export function resolveTapTarget(tree: UiTree, selector: Selector): TapTarget {
  const matches = tree.elements.filter((element) => selector.matches(element));
  const [element] = matches;
  if (element === undefined) {
    throw new DomainError('ELEMENT_NOT_FOUND', `No UI Element matches ${selector.describe()}`, NOT_FOUND_HINT);
  }
  if (matches.length > 1) {
    const shown = matches.slice(0, MAX_LISTED).map(listing).join('; ');
    throw new DomainError(
      'ELEMENT_NOT_UNIQUE',
      `${matches.length} UI Elements match ${selector.describe()}; nothing was tapped. First ${Math.min(matches.length, MAX_LISTED)}: ${shown}`,
      NOT_UNIQUE_HINT,
    );
  }

  const { left, top, right, bottom } = element.bounds;
  const x = Math.floor((left + right) / 2);
  const y = Math.floor((top + bottom) / 2);
  const { width, height } = tree.screenSize;
  if (right <= left || bottom <= top || x < 0 || y < 0 || x >= width || y >= height) {
    throw new DomainError(
      'ELEMENT_NOT_FOUND',
      `The UI Element matching ${selector.describe()} has no tappable area on screen: ${boundsText(element.bounds)}`,
      NOT_FOUND_HINT,
    );
  }
  return { element, screenPoint: { x, y } };
}
