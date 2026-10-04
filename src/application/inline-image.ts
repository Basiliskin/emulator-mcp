import { shownSizeFor, type MaxWidth, type PixelSize } from '../domain/screen/max-width.js';
import type { ScreenshotShrinker } from '../domain/screen/screenshot-shrinker.js';

export interface InlineImage {
  readonly png: Uint8Array;
  readonly shownSize: PixelSize;
  readonly screenSize: PixelSize;
}

export async function prepareInlineImage(png: Uint8Array, maxWidth: MaxWidth | undefined, shrinker: ScreenshotShrinker): Promise<InlineImage> {
  const screenSize = shrinker.readSize(png);
  const target = shownSizeFor(screenSize, maxWidth);
  if (target === screenSize) return { png, shownSize: screenSize, screenSize };
  const shrunk = await shrinker.shrink(png, target);
  return { png: shrunk, shownSize: shrinker.readSize(shrunk), screenSize };
}
