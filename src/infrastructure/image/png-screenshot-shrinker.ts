import sharp from 'sharp';
import type { PixelSize } from '../../domain/screen/max-width.js';
import type { ScreenshotShrinker } from '../../domain/screen/screenshot-shrinker.js';
import { DomainError } from '../../domain/shared/errors.js';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR_TYPE = [0x49, 0x48, 0x44, 0x52];
const HEADER_LENGTH = 24;
const HINT = 'Try again; if max_width was given, call again without max_width.';

function screenshotFailed(message: string): DomainError {
  return new DomainError('SCREENSHOT_FAILED', message, HINT);
}

function startsWith(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return expected.every((value, index) => bytes[offset + index] === value);
}

export class PngScreenshotShrinker implements ScreenshotShrinker {
  readSize(png: Uint8Array): PixelSize {
    if (png.byteLength < HEADER_LENGTH) {
      throw screenshotFailed(`The image is ${png.byteLength} bytes, too short to hold a PNG header`);
    }
    if (!startsWith(png, 0, PNG_SIGNATURE)) throw screenshotFailed('The image does not start with the PNG signature');
    if (!startsWith(png, 12, IHDR_TYPE)) throw screenshotFailed('The first PNG chunk is not IHDR');
    const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
    return { width: header.getUint32(16), height: header.getUint32(20) };
  }

  async shrink(png: Uint8Array, target: PixelSize): Promise<Uint8Array> {
    try {
      const shrunk = await sharp(png)
        .resize(target.width, target.height, { fit: 'fill', kernel: 'lanczos3' })
        .png()
        .toBuffer();
      return new Uint8Array(shrunk);
    } catch (error) {
      if (error instanceof DomainError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw screenshotFailed(`The image could not be shrunk: ${reason}`);
    }
  }
}
