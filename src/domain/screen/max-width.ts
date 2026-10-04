import { DomainError } from '../shared/errors.js';

export interface PixelSize {
  readonly width: number;
  readonly height: number;
}

export const MAX_WIDTH_RULE =
  'a whole number of pixels, 1 or more, that the Inline Image is at most wide; the aspect ratio is kept and the image is never enlarged';

declare const maxWidthBrand: unique symbol;

export type MaxWidth = number & { readonly [maxWidthBrand]: true };

export const MaxWidth = {
  parse(raw: number): MaxWidth {
    if (!Number.isInteger(raw) || raw < 1) {
      throw new DomainError(
        'INVALID_ARGUMENT',
        `Invalid max_width: ${String(raw)}`,
        `Pass max_width as ${MAX_WIDTH_RULE}, or leave max_width out to get the full-size image.`,
      );
    }
    return raw as MaxWidth;
  },
};

// Height is the real height scaled by maxWidth / realWidth, rounded to the nearest whole pixel, never below 1.
export function shownSizeFor(screenSize: PixelSize, maxWidth: MaxWidth | undefined): PixelSize {
  if (maxWidth === undefined || maxWidth >= screenSize.width) return screenSize;
  return {
    width: maxWidth,
    height: Math.max(1, Math.round((screenSize.height * maxWidth) / screenSize.width)),
  };
}
