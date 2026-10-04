import type { PixelSize } from './max-width.js';

export interface ScreenshotShrinker {
  // Reads width and height from the PNG header only, with no decoding of the image data.
  // Throws DomainError SCREENSHOT_FAILED with a hint when the header is missing or cut short.
  readSize(png: Uint8Array): PixelSize;

  // Returns a new valid PNG of exactly the target width and height; the input bytes are never changed.
  // The target is smaller than the source in width; the caller decides when no Shrink is needed.
  // Throws DomainError SCREENSHOT_FAILED with a hint whenever it cannot produce that image.
  shrink(png: Uint8Array, target: PixelSize): Promise<Uint8Array>;
}
